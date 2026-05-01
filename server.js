require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const mongoose = require('mongoose');
const fetch   = require('node-fetch');

const app = express();
app.use(cors({ origin: '*' }));
app.use(express.json());

// ─────────────────────────────────────────────────────
// MONGODB CONNECTION
// ─────────────────────────────────────────────────────
const MONGO_URI = process.env.MONGO_URI ||
  'mongodb://admin123:Vishwa2004@ac-k0i5tyb-shard-00-00.tjbdnsl.mongodb.net:27017,ac-k0i5tyb-shard-00-01.tjbdnsl.mongodb.net:27017,ac-k0i5tyb-shard-00-02.tjbdnsl.mongodb.net:27017/?ssl=true&replicaSet=atlas-mdf57o-shard-0&authSource=admin&appName=Cluster0';

mongoose.connect(MONGO_URI)
  .then(() => console.log('✅ MongoDB Atlas connected'))
  .catch(err => { console.error('❌ MongoDB error:', err.message); process.exit(1); });

// ─────────────────────────────────────────────────────
// USER SCHEMA
// ─────────────────────────────────────────────────────
const userSchema = new mongoose.Schema({
  name:           { type: String, trim: true },
  age:            { type: Number },
  dream:          { type: String },
  status:         { type: String },
  statusDetails:  [String],
  statusExtra:    { type: String, default: '' },
  learning:       [String],
  learningExtra:  { type: String, default: '' },
  support:        [String],
  supportExtra:   { type: String, default: '' },
  working:        { type: Boolean, default: false },
  workDetails:    { type: String, default: '' },
  email:          { type: String, required: true, unique: true, lowercase: true, trim: true },
  password:       { type: String, required: true },
  learningScores: {
    visual:      { type: Number, default: 0 },
    audio:       { type: Number, default: 0 },
    text:        { type: Number, default: 0 },
    interactive: { type: Number, default: 0 }
  },
  following:  [String],
  followers:  [String],
  isPublic:   { type: Boolean, default: true },
  chatHistory:[{ role: String, text: String, ts: Date }]
}, { timestamps: true });

const User = mongoose.model('User', userSchema);

// ─────────────────────────────────────────────────────
// JWT HELPER
// ─────────────────────────────────────────────────────
const JWT_SECRET = process.env.JWT_SECRET || 'dreamlearner_secret_2024';
const signToken  = (id, email) => jwt.sign({ id, email }, JWT_SECRET, { expiresIn: '30d' });

function auth(req, res, next) {
  const h = req.headers.authorization;
  if (!h) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(h.split(' ')[1], JWT_SECRET);
    next();
  } catch { res.status(403).json({ error: 'Invalid token' }); }
}

// ─────────────────────────────────────────────────────
// GEMINI AI HELPER
// ─────────────────────────────────────────────────────
const GEMINI_KEY   = process.env.GEMINI_API_KEY || '';
const GEMINI_URL   = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_KEY}`;

async function askGemini(systemPrompt, userMessage) {
  if (!GEMINI_KEY) throw new Error('GEMINI_API_KEY not set');
  const body = {
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: 'user', parts: [{ text: userMessage }] }],
    generationConfig: { temperature: 0.85, maxOutputTokens: 300 }
  };
  const res  = await fetch(GEMINI_URL, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Gemini error');
  return data.candidates?.[0]?.content?.parts?.[0]?.text || 'I'm here for you. Tell me more!';
}

// ─────────────────────────────────────────────────────
// ROUTES
// ─────────────────────────────────────────────────────

// Health check
app.get('/health', (_, res) => res.json({ ok: true, msg: 'Dream Learner API running 🚀' }));

// ── SIGNUP ──────────────────────────────────────────
app.post('/api/signup', async (req, res) => {
  try {
    const { email, password, ...rest } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

    const exists = await User.findOne({ email: email.toLowerCase() });
    if (exists) return res.status(409).json({ error: 'Account already exists with this email' });

    const hashed = await bcrypt.hash(password, 12);
    const user   = await User.create({ ...rest, email: email.toLowerCase(), password: hashed });
    const token  = signToken(user._id, user.email);

    res.status(201).json({
      token,
      user: { id: user._id, name: user.name, email: user.email, dream: user.dream,
              age: user.age, status: user.status, learning: user.learning,
              support: user.support, working: user.working, workDetails: user.workDetails,
              learningScores: user.learningScores, following: user.following,
              followers: user.followers, isPublic: user.isPublic }
    });
  } catch (err) {
    console.error('Signup error:', err);
    res.status(500).json({ error: 'Signup failed. Please try again.' });
  }
});

// ── LOGIN ────────────────────────────────────────────
app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) return res.status(401).json({ error: 'No account found with this email' });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(401).json({ error: 'Incorrect password' });

    const token = signToken(user._id, user.email);
    res.json({
      token,
      user: { id: user._id, name: user.name, email: user.email, dream: user.dream,
              age: user.age, status: user.status, learning: user.learning,
              support: user.support, working: user.working, workDetails: user.workDetails,
              statusDetails: user.statusDetails, statusExtra: user.statusExtra,
              learningExtra: user.learningExtra, supportExtra: user.supportExtra,
              learningScores: user.learningScores, following: user.following,
              followers: user.followers, isPublic: user.isPublic }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// ── UPDATE SCORES ────────────────────────────────────
app.patch('/api/scores', auth, async (req, res) => {
  try {
    const { learningScores } = req.body;
    const user = await User.findByIdAndUpdate(
      req.user.id,
      { $set: { learningScores } },
      { new: true }
    );
    res.json({ learningScores: user.learningScores });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save scores' });
  }
});

// ── UPDATE FOLLOWING ─────────────────────────────────
app.patch('/api/following', auth, async (req, res) => {
  try {
    const { following } = req.body;
    await User.findByIdAndUpdate(req.user.id, { $set: { following } });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update following' });
  }
});

// ── GEMINI AI CHAT ───────────────────────────────────
app.post('/api/ai', auth, async (req, res) => {
  try {
    const { message, userName, userDream, userStatus, userLearning } = req.body;
    if (!message) return res.status(400).json({ error: 'Message required' });

    const systemPrompt = `You are a warm, deeply empathetic dream mentor inside an app called Dream Learner.

Your student's profile:
- Name: ${userName || 'friend'}
- Dream: "${userDream || 'their dream'}"
- Current status: ${userStatus || 'exploring'}
- Learning style: ${(userLearning || []).join(', ') || 'various styles'}

Your personality rules:
1. Speak like a caring, wise mentor — never robotic or corporate
2. Use their name (${userName || 'friend'}) naturally in your response
3. When they're frustrated or sad, validate their feelings FIRST before giving advice
4. When they're excited, match their energy enthusiastically
5. Give concrete, actionable advice tailored to their specific dream
6. Keep responses warm but concise — under 4 sentences unless they ask something deep
7. End with an encouraging question or motivating thought when appropriate
8. Never say "I'm an AI" — stay in mentor character always
9. Reference their dream specifically to make them feel understood
10. Be emotionally intelligent — read the tone of their message`;

    const reply = await askGemini(systemPrompt, message);

    // Optionally save last 20 messages to DB
    await User.findByIdAndUpdate(req.user.id, {
      $push: {
        chatHistory: {
          $each:  [{ role: 'user', text: message, ts: new Date() }, { role: 'ai', text: reply, ts: new Date() }],
          $slice: -40
        }
      }
    });

    res.json({ reply });
  } catch (err) {
    console.error('AI error:', err.message);
    // Graceful fallback if Gemini key not set
    const fallbacks = [
      `I'm here for you, ${req.body.userName||'friend'}! Every step forward counts, no matter how small. What's on your mind right now?`,
      `Your dream of "${req.body.userDream||'greatness'}" is worth every struggle. What's one small thing you can do today toward it?`,
      `Progress isn't always visible — like a seed underground, you're growing before you see it. Keep going!`
    ];
    res.json({ reply: fallbacks[Math.floor(Math.random()*fallbacks.length)], fallback: true });
  }
});

// ── GET PROFILE ──────────────────────────────────────
app.get('/api/me', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password -chatHistory');
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// ─────────────────────────────────────────────────────
// START
// ─────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));
