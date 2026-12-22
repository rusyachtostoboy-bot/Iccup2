import * as cheerio from 'cheerio';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.status(200).end();
  }

  const nick = String(req.query.nick || '').trim();
  if (!nick || !/^[a-zA-Z0-9_.\-\[\]~^]+$/.test(nick)) {
    return res.status(400).json({ error: 'Укажите корректный никнейм iccup.com (?nick=...)' });
  }

  const url = `https://iccup.com/dota/gamingprofile/${encodeURIComponent(nick)}.html`;

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8'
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
    const bodyText = $('body').text().replace(/\s+/g, ' ');

    // Извлекаем базовые показатели профиля со страницы iccup.com
    const ptsMatch = bodyText.match(/(\d{1,2}\s?\d{3})\s*(?:pts|птс)/i);
    const pts = ptsMatch ? parseInt(ptsMatch[1].replace(/\s/g, ''), 10) : null;

    const wlMatch = bodyText.match(/(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)/);
    const wins = wlMatch ? parseInt(wlMatch[1], 10) : null;
    const losses = wlMatch ? parseInt(wlMatch[2], 10) : null;

    const kdaMatch = bodyText.match(/KDA[:\s]+([\d.]+)/i);
    const kda = kdaMatch ? parseFloat(kdaMatch[1]) : null;

    const rankMatch = bodyText.match(/\b([ABCD][+-]?|G)\b\s*(?:ранг|rank)?/i);

    // Парсим строки истории матчей из таблиц, если они присутствуют
    const matches = [];
    $('table tr').each((i, tr) => {
      if (matches.length >= 15) return;
      const cells = $(tr).find('td').map((_, td) => $(td).text().trim()).get();
      if (cells.length >= 4) {
        const text = cells.join(' ');
        const score = text.match(/(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)/);
        if (score) {
          matches.push({
            id: 90000 + i,
            hero: cells[0] || 'Hero',
            win: /win|победа|\+/i.test(text),
            k: parseInt(score[1], 10),
            d: parseInt(score[2], 10),
            a: parseInt(score[3], 10),
            cs: 0,
            ptsDelta: (() => {
              const dm = text.match(/([+-]\d{2,3})/);
              return dm ? parseInt(dm[1], 10) : 0;
            })(),
            dur: (() => {
              const tm = text.match(/(\d{2}:\d{2})/);
              return tm ? tm[1] : '35:00';
            })()
          });
        }
      }
    });

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 's-maxage=120, stale-while-revalidate=300');
    return res.status(200).json({
      source: 'iccup.com',
      sourceUrl: url,
      fetchedAt: new Date().toISOString(),
      nick,
      pts,
      rank: rankMatch ? rankMatch[1].toUpperCase() : null,
      wins,
      losses,
      kda,
      matches
    });
  } catch (err) {
    return res.status(502).json({
      error: 'Не удалось загрузить профиль с iccup.com',
      details: err.message,
      sourceUrl: url
    });
  }
}
