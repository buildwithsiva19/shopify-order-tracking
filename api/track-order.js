const RATE_LIMIT = new Map();

function checkRateLimit(ip) {
  const now = Date.now();
  const windowMs = 60 * 1000; // 1 minute
  const maxRequests = 10; // max 10 requests per minute per IP

  if (!RATE_LIMIT.has(ip)) {
    RATE_LIMIT.set(ip, { count: 1, start: now });
    return true;
  }

  const data = RATE_LIMIT.get(ip);

  if (now - data.start > windowMs) {
    RATE_LIMIT.set(ip, { count: 1, start: now });
    return true;
  }

  if (data.count >= maxRequests) {
    return false;
  }

  data.count++;
  return true;
}

function validateOrderNumber(orderNumber) {
  const cleaned = orderNumber.replace('#', '').trim();
  // Only allow numbers and letters, max 20 chars
  return /^[a-zA-Z0-9-]{1,20}$/.test(cleaned);
}

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length < 255;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Shop-Request');

  if (req.method === 'GET') {
    return res.status(200).json({ status: 'ok' });
  }

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  // 1. Secret header check
  // const shopRequestHeader = req.headers['x-shop-request'];
  // const expectedSecret = process.env.REQUEST_SECRET;
  // if (!shopRequestHeader || shopRequestHeader !== expectedSecret) {
  //  return res.status(403).json({ error: 'Unauthorized' });
  // }

  // 2. Rate limiting
  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown';
  if (!checkRateLimit(ip)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a minute.' });
  }

  const { orderNumber, email, shop } = req.body;

  // 3. Input validation
  if (!orderNumber || !email || !shop) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  if (!validateOrderNumber(orderNumber)) {
    return res.status(400).json({ error: 'Invalid order number' });
  }

  if (!validateEmail(email)) {
    return res.status(400).json({ error: 'Invalid email address' });
  }

  // 4. Validate shop domain format
  if (!shop.endsWith('.myshopify.com') || shop.length > 100) {
    return res.status(400).json({ error: 'Invalid shop domain' });
  }

  const shopKey = shop
    .replace('.myshopify.com', '')
    .replace(/-/g, '_')
    .replace(/\./g, '_')
    .toUpperCase();

  // 5. Get credentials from Vercel env
  const clientId = process.env[`SHOPIFY_CLIENT_ID_${shopKey}`];
  const clientSecret = process.env[`SHOPIFY_CLIENT_SECRET_${shopKey}`];
  const staticToken = process.env[`SHOPIFY_TOKEN_${shopKey}`];

  let token = staticToken;

  if (!token && clientId && clientSecret) {
    try {
      const tokenResponse = await fetch(
        `https://${shop}/admin/oauth/access_token`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: clientId,
            client_secret: clientSecret,
            grant_type: 'client_credentials'
          })
        }
      );
      const tokenData = await tokenResponse.json();
      token = tokenData.access_token;
    } catch (err) {
      return res.status(500).json({ error: 'Authentication failed' });
    }
  }

  if (!token) {
    return res.status(403).json({ error: 'Store not configured' });
  }

  try {
    const query = orderNumber.replace('#', '').trim();
    const response = await fetch(
      `https://${shop}/admin/api/2024-04/orders.json?name=${encodeURIComponent('#' + query)}&status=any`,
      {
        headers: {
          'X-Shopify-Access-Token': token,
          'Content-Type': 'application/json'
        }
      }
    );
    const data = await response.json();

    if (!data.orders || data.orders.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const order = data.orders.find(
      o => o.email && o.email.toLowerCase() === email.toLowerCase().trim()
    );

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    // 6. Return only necessary fields — never expose full order object
    return res.status(200).json({
      order: {
        name: order.name,
        created_at: order.created_at,
        financial_status: order.financial_status,
        fulfillment_status: order.fulfillment_status,
        shipping_address: order.shipping_address
          ? {
              city: order.shipping_address.city,
              country: order.shipping_address.country
            }
          : null,
        line_items: order.line_items.map(item => ({
          title: item.title,
          variant_title: item.variant_title,
          quantity: item.quantity,
          price: item.price,
          currency: order.currency
        })),
        fulfillments: order.fulfillments.map(f => ({
          created_at: f.created_at,
          status: f.status,
          tracking_number: f.tracking_number,
          tracking_url: f.tracking_url
        }))
      }
    });
  } catch (err) {
    return res.status(500).json({ error: 'Something went wrong' });
  }
}