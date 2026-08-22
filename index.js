// server.js
const express = require('express');
const axios = require('axios');
const cors = require('cors');
const path = require('path');
const os = require('os');

const app = express();
const PORT = 3001;
const LLAMA_URL = 'http://localhost:8000';

app.use(cors());
app.use(express.json());

// Serve static files from public directory
app.use(express.static(path.join(__dirname, 'public')));

//MongoDB
const { MongoClient, ObjectId } = require('mongodb');

const MONGO_URL = 'mongodb://localhost:27017';
const DB_NAME = 'llmChats';
const COLLECTION_NAME = 'chatHistory';

let chatCollection;

async function initMongo() {
  const client = new MongoClient(MONGO_URL);
  await client.connect();
  const db = client.db(DB_NAME);
  chatCollection = db.collection(COLLECTION_NAME);
  console.log('Connected to MongoDB:', DB_NAME);
}

// Serve index.html
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Serve chatHistory.html
app.get('/chatHistory', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'chatHistory.html'));
});


// Serve singleChat.html
app.get('/singleChat', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'singleChat.html'));
});

// when jQuery's API call from chatHistory.html
// Returns every saved chat as a JSON array, most recent first.
// Only the fields the list view needs are projected — keep the
// (potentially long) response text out of the list payload.
app.get('/getChatHistory', async (req, res) => {
  try {
    const docs = await chatCollection
      .find({})
      .project({ question: 1, datetime: 1, userRating: 1 })
      .sort({ datetime: -1 })
      .toArray();

    res.json(docs);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// when jQuery's API call from singleChat.html
// Returns one full chat document (question, response, datetime,
// userRating, userFeedback) by its Mongo _id, passed as ?docID=
app.get('/getSingleChat', async (req, res) => {
  try {
    const { docID } = req.query;

    if (!docID) {
      return res.status(400).json({ error: 'docID parameter required' });
    }
    if (!ObjectId.isValid(docID)) {
      return res.status(400).json({ error: 'invalid docID' });
    }

    const doc = await chatCollection.findOne({ _id: new ObjectId(docID) });

    if (!doc) {
      return res.status(404).json({ error: 'document not found' });
    }

    res.json(doc);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});


// API endpoint for model query
// ---- Chat endpoint ----
app.post('/gajenModel', async (req, res) => {
  try {
    // Accept question from either query params or POST body
    const userMessage = req.query.question || req.body.question;

    if (!userMessage) {
      return res.status(400).json({ error: 'question parameter required' });
    }

    const retrievalRes = await fetch('http://localhost:8001/retrieve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: userMessage, n_results: 3 })
    });
    const { chunks, distances } = await retrievalRes.json();

    const SIMILARITY_THRESHOLD = 0.65; // tune this by testing; related to distance in retrieval_service.py
    const bestDistance = distances && distances.length ? distances[0] : Infinity;
    const hasRelevantContext = chunks.length > 0 && bestDistance <= SIMILARITY_THRESHOLD;

    let prompt;
    if (hasRelevantContext) {
      const context = chunks.join('\n\n');
      prompt = `Use the context below to answer the question. If the answer isn't fully in the context, say Sorry No Data available.
Context:
${context}
Question: ${userMessage}
Answer:`;
    } else {
      // No good match — skip context, let the model answer from its own knowledge
      prompt = `Answer the following question using your own knowledge.
Question: ${userMessage}
Answer:`;
    }

    const genRes = await fetch('http://localhost:8000/completion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, n_predict: 200 })
    });
    const genData = await genRes.json();
    const answer = genData.content;

    // Persist this exchange to MongoDB
    let insertedId = null;
    try {
      const doc = {
        question: userMessage,
        response: answer,
        datetime: new Date(),
        userRating: null,
        userFeedback: null
      };
      const result = await chatCollection.insertOne(doc);
      insertedId = result.insertedId;
    } catch (dbErr) {
      // Don't fail the whole request just because logging failed
      console.error('Failed to save chat history:', dbErr.message);
    }

    res.json({
      answer,
      usedRag: hasRelevantContext,
      chatId: insertedId
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ---- Rating endpoint ----
// body: { rating: 'Perfect' | 'OK' | 'Imperfect' | 'Weird' }
app.patch('/gajenModel/:id/rating', async (req, res) => {
  try {
    const { id } = req.params;
    const { rating } = req.body;

    const allowedRatings = ['Perfect', 'OK', 'Imperfect', 'Weird'];
    if (!allowedRatings.includes(rating)) {
      return res.status(400).json({ error: `rating must be one of: ${allowedRatings.join(', ')}` });
    }

    const result = await chatCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: { userRating: rating } }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'chat entry not found' });
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ---- Feedback endpoint ----
// body: { feedback: 'free text' }
app.patch('/gajenModel/:id/feedback', async (req, res) => {
  try {
    const { id } = req.params;
    const { feedback } = req.body;

    if (!feedback || !feedback.trim()) {
      return res.status(400).json({ error: 'feedback text required' });
    }

    const result = await chatCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: { userFeedback: feedback.trim() } }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'chat entry not found' });
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

//deleteAllchatHistory
app.delete('/deleteChatHistory', async (req, res) => {
  try {
    const result = await chatCollection.deleteMany({});

    res.json({
      message: 'Chat history deleted',
      deletedCount: result.deletedCount
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

//delete particular chat only
app.delete('/deleteSingleChat', async (req, res) => {
  try {
    const { chatID } = req.query;

    if (!chatID) {
      return res.status(400).json({ error: 'chatID parameter required' });
    }
    if (!ObjectId.isValid(chatID)) {
      return res.status(400).json({ error: 'invalid chatID' });
    }

    const result = await chatCollection.deleteOne({ _id: new ObjectId(chatID) });

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'document not found' });
    }

    res.json({ message: 'Chat deleted', deletedCount: result.deletedCount });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get local IP address
function getLocalIP() {
  const interfaces = os.networkInterfaces();
  
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      // Skip internal and non-IPv4 addresses
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

const localIP = getLocalIP();

initMongo()
  .then(() => {
app.listen(PORT, '0.0.0.0', () => {
  console.log('\n' + '='.repeat(50));
  console.log('🚀 Server is running!');
  console.log('='.repeat(50));
  console.log(`Local: http://localhost:${PORT}`);
  console.log(`LAN:   http://${localIP}:${PORT}`);
  console.log('='.repeat(50) + '\n');
});
  })
  .catch(err => {
    console.error('Mongo connection failed:', err);
    process.exit(1); // don't serve traffic without a DB
  });