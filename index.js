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

// Serve index.html
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// API endpoint for model query
app.post('/gajenModel', async (req, res) => {
  try {
    // Accept question from either query params or POST body
    const userMessage = req.query.question || req.body.question;
    
    if (!userMessage) {
      return res.status(400).json({ error: 'question parameter required' });
    }

    /*
    // Forward to llama.cpp
    const response = await axios.post(`${LLAMA_URL}/completion`, {
      prompt: userMessage,
      n_predict: 256,
      temperature: 0.7,
    });
    */

    const retrievalRes = await fetch('http://localhost:8001/retrieve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: userMessage, n_results: 3 })
    });
    const { chunks } = await retrievalRes.json();
    const context = chunks.join('\n\n');

    // Step 2: build prompt and call llama-server
    const prompt = `Use the context below to answer the question. If the answer isn't in the context, say sorry; No data available!

Context:
${context}

Question: ${userMessage}
Answer:`;

    const genRes = await fetch('http://localhost:8080/completion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, n_predict: 200 })
    });
    const genData = await genRes.json();

    res.json({ answer:  });

    /*
    res.json({
      question,
      answer: response.data.content || response.data.completion,
    });
    */

    res.json({
      question,
      answer: genData.content || response.data.completion,
    });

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

app.listen(PORT, '0.0.0.0', () => {
  console.log('\n' + '='.repeat(50));
  console.log('🚀 Server is running!');
  console.log('='.repeat(50));
  console.log(`Local: http://localhost:${PORT}`);
  console.log(`LAN:   http://${localIP}:${PORT}`);
  console.log('='.repeat(50) + '\n');
});