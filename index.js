// server.js
const express = require('express');
const axios = require('axios');
const cors = require('cors');
const path = require('path');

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
    const { question } = req.query;
    
    if (!question) {
      return res.status(400).json({ error: 'question parameter required' });
    }

    // Forward to llama.cpp
    const response = await axios.post(`${LLAMA_URL}/completion`, {
      prompt: question,
      n_predict: 256,
      temperature: 0.7,
    });

    res.json({
      question,
      answer: response.data.content || response.data.completion,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
  console.log(`Access from LAN: http://192.168.X.X:${PORT}`);
});