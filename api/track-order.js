const RATE_LIMIT = new Map();

function checkRateLimit(ip) {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxRequests = 10;
  if (!RATE_LIMIT.has(ip)) {
    RATE_LIMIT.set(ip, { count: 1, start: now });
    return true;
  }
  const data = RATE_LIMIT.get(ip);
  if (now - data.start > windowMs) {
    RATE_LIMIT.set(ip, { count: 1, start: now });
    return true;
  }
  if (data.count >= maxRequests) return false;
  data.count++;
  return true;
}

function validateOrderNumber(orderNumber) {
  const cleaned = orderNumber.replace('#', '').trim();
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

  // Secret header check
  const shopRequestHeader = req.headers['x-shop-request'];
  const expectedSecret = process.env.REQUEST_SECRET;
  if (!shopRequestHeader || shopRequestHeader !== expectedSecret) {
    return res.status(403).json({ error: 'Unauthorized' });
  }

  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown';
  if (!checkRateLimit(ip)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a minute.' });
  }

  const { orderNumber, email, shop } = req.body;

  if (!orderNumber || !email || !shop) {
    return res.status(400).json({ error: 'Missing required fields' });
  }
  if (!validateOrderNumber(orderNumber)) {
    return res.status(400).json({ error: 'Invalid order number' });
  }
  if (!validateEmail(email)) {
    return res.status(400).json({ error: 'Invalid email address' });
  }
  if (!shop.endsWith('.myshopify.com') || shop.length > 100) {
    return res.status(400).json({ error: 'Invalid shop domain' });
  }

  const shopKey = shop
    .replace('.myshopify.com', '')
    .replace(/-/g, '_')
    .replace(/\./g, '_')
    .toUpperCase();

  const token = process.env[`SHOPIFY_TOKEN_${shopKey}`];
  console.log('Shop key:', shopKey, '| Token found:', !!token);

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