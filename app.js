const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(express.static(path.join(__dirname, 'public')));

// Store users with additional metadata
const users = {};
const messageHistory = {};

// Utility functions
const sanitizeInput = (input) => {
  if (typeof input !== 'string') return '';
  return input.trim().substring(0, 100); // Limit length
};

const isValidUsername = (username) => {
  return username && username.length >= 2 && username.length <= 20 && /^[a-zA-Z0-9_-]+$/.test(username);
};

const getCurrentTime = () => {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
};

io.on('connection', (socket) => {
  console.log(`✅ A user connected with ID: ${socket.id}`);

  // Handle user registration
  socket.on('add user', (username) => {
    const sanitizedUsername = sanitizeInput(username);
    
    if (!isValidUsername(sanitizedUsername)) {
      socket.emit('error', 'Invalid username. Use 2-20 characters, letters, numbers, hyphens, and underscores only.');
      return;
    }

    if (users[sanitizedUsername]) {
      socket.emit('error', 'Username already taken. Please choose another.');
      return;
    }

    socket.username = sanitizedUsername;
    users[sanitizedUsername] = {
      socketId: socket.id,
      joinTime: new Date(),
      isOnline: true
    };
    
    console.log(`User '${sanitizedUsername}' registered with socket ID ${socket.id}`);
    
    // Initialize message history for this user
    if (!messageHistory[sanitizedUsername]) {
      messageHistory[sanitizedUsername] = {};
    }
    
    // Broadcast the updated user list to everyone
    io.emit('update users', Object.keys(users));
    socket.emit('login success', sanitizedUsername);
  });

  // Handle private messages
  socket.on('private message', ({ recipient, message }) => {
    const sanitizedMessage = sanitizeInput(message);
    const recipientData = users[recipient];
    const sender = Object.keys(users).find(key => users[key].socketId === socket.id);

    if (!sender) {
      socket.emit('error', 'You must be logged in to send messages.');
      return;
    }

    if (!sanitizedMessage) {
      socket.emit('error', 'Message cannot be empty.');
      return;
    }

    if (!recipientData) {
      socket.emit('error', `User '${recipient}' not found.`);
      return;
    }

    const messageData = {
      sender,
      message: sanitizedMessage,
      time: getCurrentTime(),
      timestamp: Date.now()
    };

    console.log(`Sending message from ${sender} to ${recipient}`);
    
    // Store message in history
    if (!messageHistory[sender][recipient]) {
      messageHistory[sender][recipient] = [];
    }
    if (!messageHistory[recipient][sender]) {
      messageHistory[recipient][sender] = [];
    }
    
    messageHistory[sender][recipient].push(messageData);
    messageHistory[recipient][sender].push(messageData);

    // Send message to recipient
    io.to(recipientData.socketId).emit('private message', messageData);
    
    // Send message back to sender for confirmation
    socket.emit('private message', messageData);
  });

  // Handle typing indicators
  socket.on('typing', ({ recipient, isTyping }) => {
    const sender = Object.keys(users).find(key => users[key].socketId === socket.id);
    if (sender && users[recipient]) {
      io.to(users[recipient].socketId).emit('typing', { sender, isTyping });
    }
  });

  // Handle user disconnection
  socket.on('disconnect', () => {
    const username = Object.keys(users).find(key => users[key].socketId === socket.id);
    if (username) {
      users[username].isOnline = false;
      delete users[username];
      
      // Broadcast the updated user list
      io.emit('update users', Object.keys(users));
      console.log(`❌ User '${username}' disconnected`);
    }
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📱 Open your browser and navigate to the URL above to start chatting!`);
});