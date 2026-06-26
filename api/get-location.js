export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const ipinfoToken = process.env.IPINFO_TOKEN;

  if (!ipinfoToken) {
    return res.status(500).json({ error: 'Not configured' });
  }

  try {
    const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress;
    
    const response = await fetch(
      `https://ipinfo.io/${ip}/json?token=${ipinfoToken}`
    );
    const data = await response.json();

    // Only return country — nothing else needed
    return res.status(200).json({
      country: data.country || null
    });
  } catch (err) {
    return res.status(200).json({ country: null });
  }
}