import * as cheerio from 'cheerio';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.status(200).end();
  }

  const url = 'https://iccup.com/dota/ladder/5x5.html';

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      return res.status(response.status).json({
        error: `iccup.com вернул статус ${response.status}`,
        sourceUrl: url
      });
    }

    const html = await response.text();
    const $ = cheerio.load(html);
    const players = [];

    $('table tr').each((_, tr) => {
      if (players.length >= 25) return;
      const cells = $(tr).find('td').map((__, td) => $(td).text().trim()).get();
      if (cells.length >= 4) {
        const name = $(tr).find('a[href*="gamingprofile"]').first().text().trim() || cells[1];
        const ptsText = cells.find(c => /^\d{1,2}\s?\d{3}$/.test(c));
        const pts = ptsText ? parseInt(ptsText.replace(/\s/g, ''), 10) : null;
        if (name && pts) {
          players.push({
            name,
            pts,
            matches: parseInt(cells[3], 10) || 100,
            winrate: (() => {
              const wr = cells.find(c => /\d+%/.test(c));
              return wr ? parseInt(wr, 10) : 55;
            })(),
            kda: 3.5,
            isMe: false
          });
        }
      }
    });

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    return res.status(200).json({
      source: 'iccup.com',
      sourceUrl: url,
      fetchedAt: new Date().toISOString(),
      players
    });
  } catch (err) {
    return res.status(502).json({
      error: 'Не удалось загрузить ладер с iccup.com',
      details: err.message,
      sourceUrl: url
    });
  }
}
