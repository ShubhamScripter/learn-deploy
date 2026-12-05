const express = require('express');

const router = express.Router();

// An in-memory "database". It lives inside the container's RAM, so it is wiped
// every time the container restarts. That is deliberate: it demonstrates that
// containers are disposable and must not store important state inside themselves.
// Real apps keep state in a database outside the container (RDS, DynamoDB, ...).
let notes = [{ id: 1, text: 'Containers are disposable. State lives outside.' }];
let nextId = 2;

router.get('/', (req, res) => {
  res.json({ count: notes.length, notes });
});

router.post('/', (req, res) => {
  const text = (req.body && req.body.text) || '';
  if (!text.trim()) {
    return res.status(400).json({ error: 'Field "text" is required.' });
  }
  const note = { id: nextId++, text: text.trim() };
  notes.push(note);
  res.status(201).json(note);
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const before = notes.length;
  notes = notes.filter((n) => n.id !== id);
  if (notes.length === before) {
    return res.status(404).json({ error: `No note with id ${id}` });
  }
  res.status(204).end();
});

module.exports = router;
