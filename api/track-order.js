export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'GET') {
    return res.status(200).json({ status: 'ok' });
  }

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { orderNumber, email, shop } = req.body;

  if (!orderNumber || !email || !shop) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  const shopKey = shop
    .replace('.myshopify.com', '')
    .replace(/-/g, '_')
    .replace(/\./g, '_')
    .toUpperCase();

  // Get client credentials for this shop
  const clientId = process.env[`SHOPIFY_CLIENT_ID_${shopKey}`];
  const clientSecret = process.env[`SHOPIFY_CLIENT_SECRET_${shopKey}`];
  const accessToken = process.env[`SHOPIFY_TOKEN_${shopKey}`];

  // Use static token if available, otherwise use OAuth
  let token = accessToken;

  if (!token && clientId && clientSecret) {
    try {
      // Get access token using client credentials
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
    const query = orderNumber.replace('#', '');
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
      o => o.email && o.email.toLowerCase() === email.toLowerCase()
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