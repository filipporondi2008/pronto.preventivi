export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Metodo non consentito' });
  }

  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  if (!prompt) return res.status(400).json({ error: 'Prompt mancante' });
  if (prompt.length > 30000) return res.status(413).json({ error: 'Richiesta troppo lunga' });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'IA non configurata. Aggiungi ANTHROPIC_API_KEY nelle variabili ambiente di Vercel.'
    });
  }

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6',
        max_tokens: 1200,
        messages: [{ role: 'user', content: prompt }]
      })
    });

    const data = await response.json();
    if (!response.ok) {
      console.error('Anthropic API error:', response.status, data);
      return res.status(502).json({ error: 'Errore del servizio IA' });
    }

    const text = Array.isArray(data.content)
      ? data.content.map(block => block?.text || '').join('\n').trim()
      : '';

    if (!text) return res.status(502).json({ error: 'Risposta IA vuota' });
    return res.status(200).json({ text });
  } catch (error) {
    console.error('Generate endpoint error:', error);
    return res.status(500).json({ error: 'Errore interno durante la generazione' });
  }
}
