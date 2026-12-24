const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'database.json');

app.use(express.json());
app.use(express.static('public'));
app.use(session({
  secret: 'rose-khata-secret-key-123',
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false } // Change to true for HTTPS
}));

// Initial database structure
const initialDB = {
  users: [
    { id: 'admin', username: 'admin', password: bcrypt.hashSync('admin123', 10), role: 'admin' }
  ],
  products: {},
  sales: {},
  settings: {
    admin: { shop: "Rose Laboratory (Admin)", currency: "৳", email: "", limit: 10 }
  }
};

function readDB() {
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(initialDB, null, 2));
    return initialDB;
  }
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}

function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

// Middleware to check authentication
function isAuthenticated(req, res, next) {
  if (req.session.user) return next();
  res.status(401).json({ error: 'Unauthorized' });
}

// Middleware to check if user is admin
function isAdmin(req, res, next) {
  if (req.session.user && req.session.user.role === 'admin') return next();
  res.status(403).json({ error: 'Forbidden' });
}

// Auth Routes
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const db = readDB();
  const user = db.users.find(u => u.username === username);

  if (user && bcrypt.compareSync(password, user.password)) {
    req.session.user = { id: user.id, username: user.username, role: user.role };
    res.json({ id: user.id, username: user.username, role: user.role });
  } else {
    res.status(401).json({ error: 'Invalid username or password' });
  }
});

app.post('/api/logout', (req, res) => {
  req.session.destroy();
  res.json({ message: 'Logged out' });
});

app.get('/api/me', (req, res) => {
  res.json(req.session.user || null);
});

// User Management (Admin only)
app.get('/api/admin/users', isAdmin, (req, res) => {
  const db = readDB();
  res.json(db.users.map(u => ({ id: u.id, username: u.username, role: u.role })));
});

app.post('/api/admin/users', isAdmin, (req, res) => {
  const { username, password, role } = req.body;
  const db = readDB();
  if (db.users.find(u => u.username === username)) {
    return res.status(400).json({ error: 'User already exists' });
  }
  const newUser = {
    id: 'u' + Date.now().toString(36),
    username,
    password: bcrypt.hashSync(password, 10),
    role: role || 'user'
  };
  db.users.push(newUser);
  db.settings[newUser.id] = { shop: username + "'s Shop", currency: "৳", email: "", limit: 10 };
  writeDB(db);
  res.json({ id: newUser.id, username: newUser.username, role: newUser.role });
});

app.delete('/api/admin/users/:id', isAdmin, (req, res) => {
  const { id } = req.params;
  if (id === 'admin') return res.status(400).json({ error: 'Cannot delete admin' });
  const db = readDB();
  db.users = db.users.filter(u => u.id !== id);
  delete db.products[id];
  delete db.sales[id];
  delete db.settings[id];
  writeDB(db);
  res.json({ message: 'User deleted' });
});

// Data Routes (Isolated or Admin global)
app.get('/api/data', isAuthenticated, (req, res) => {
  const db = readDB();
  const userId = req.query.viewAs && req.session.user.role === 'admin' ? req.query.viewAs : req.session.user.id;

  res.json({
    products: db.products[userId] || {},
    sales: db.sales[userId] || {},
    settings: db.settings[userId] || { shop: "Shop", currency: "৳", email: "", limit: 10 }
  });
});

app.post('/api/products/:id', isAuthenticated, (req, res) => {
  const { id } = req.params;
  const db = readDB();
  const userId = req.session.user.id;

  if (!db.products[userId]) db.products[userId] = {};
  db.products[userId][id] = req.body;
  writeDB(db);
  res.json({ message: 'Saved' });
});

app.delete('/api/products/:id', isAuthenticated, (req, res) => {
  const { id } = req.params;
  const db = readDB();
  const userId = req.session.user.id;

  if (db.products[userId]) {
    delete db.products[userId][id];
    writeDB(db);
  }
  res.json({ message: 'Deleted' });
});

app.post('/api/sales/:date/:id', isAuthenticated, (req, res) => {
  const { date, id } = req.params;
  const db = readDB();
  const userId = req.session.user.id;

  if (!db.sales[userId]) db.sales[userId] = {};
  if (!db.sales[userId][date]) db.sales[userId][date] = { date, items: {} };

  if (req.body === null) {
    delete db.sales[userId][date].items[id];
    if (Object.keys(db.sales[userId][date].items).length === 0) delete db.sales[userId][date];
  } else {
    db.sales[userId][date].items[id] = req.body;
  }

  writeDB(db);
  res.json({ message: 'Saved' });
});

app.post('/api/settings', isAuthenticated, (req, res) => {
  const db = readDB();
  const userId = req.session.user.id;
  db.settings[userId] = req.body;
  writeDB(db);
  res.json({ message: 'Saved' });
});

// Admin global view
app.get('/api/admin/all-data', isAdmin, (req, res) => {
  const db = readDB();
  res.json({
    products: db.products,
    sales: db.sales,
    users: db.users.map(u => ({ id: u.id, username: u.username, role: u.role }))
  });
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
