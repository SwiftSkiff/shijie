// Adapted from words, miniprogram/utils/parse.js
const STOP = new Set([
  "a", "an", "the", "and", "or", "to", "of", "in", "on", "for", "is", "are",
  "was", "were", "be", "am", "i", "you", "we", "he", "she", "it", "they",
  "this", "that", "with", "as", "at", "by", "from", "your", "my", "our",
  "not", "but", "if", "so", "do", "did", "does", "about", "into", "than",
  "then", "there", "their", "what", "when", "where", "which", "who", "how",
  "been", "have", "has", "had", "will", "would", "can", "could", "should",
  "just", "also", "very", "more", "some", "such", "other", "its", "his",
  "her", "him", "them", "these", "those", "because", "while", "after",
  "before", "over", "under", "between", "through",
]);

function pushWord(items, seen, word, meaning) {
  const clean = String(word || "").trim().replace(/^[^A-Za-z]+|[^A-Za-z'\-]+$/g, "");
  if (!/^[A-Za-z][A-Za-z'\-]{0,40}$/.test(clean)) return;
  const key = clean.toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  items.push({
    word: clean,
    wordKey: key,
    meaning: String(meaning || "").trim(),
  });
}

function parseImportText(text) {
  const items = [];
  const seen = new Set();
  String(text || "").split(/\r?\n/).forEach((raw) => {
    let line = raw.trim();
    if (!line) return;
    line = line.replace(/^\s*(?:\d+[\.\)、]\s*|[-*•]\s+)/, "");
    line = line.replace(/\/[^/\n]{0,40}\//g, " ");
    line = line.replace(/\[[^\]]{0,40}\]/g, " ");
    line = line.replace(/\s+/g, " ").trim();
    if (!line) return;

    const paired = line.match(/^([A-Za-z][A-Za-z'\-]*(?:\s+[A-Za-z][A-Za-z'\-]*)?)\s*(?:[:：|]|[-–—]|\s)\s*(.+)$/);
    if (paired && /[\u4e00-\u9fff]/.test(paired[2])) {
      let word = paired[1];
      const wordWithPos = word.match(/^([A-Za-z][A-Za-z'\-]*)\s+(?:n|v|vt|vi|adj|adv|prep|conj|pron|num)\.?$/i);
      if (wordWithPos) word = wordWithPos[1];
      pushWord(items, seen, word.split(/\s+/)[0], paired[2]);
      return;
    }

    if (/[\u4e00-\u9fff]/.test(line)) {
      const word = line.match(/[A-Za-z][A-Za-z'\-]*/);
      const meaning = line.match(/[\u4e00-\u9fff].*/);
      if (word && meaning) pushWord(items, seen, word[0], meaning[0]);
      return;
    }

    const words = line.match(/[A-Za-z][A-Za-z'\-]*/g) || [];
    const keepEach = words.length <= 2;
    words.forEach((word) => {
      if (word.length < 2) return;
      if (!keepEach && STOP.has(word.toLowerCase())) return;
      pushWord(items, seen, word, "");
    });
  });
  return items;
}

