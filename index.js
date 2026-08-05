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
    const question = req.query.question || req.body.question;
    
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