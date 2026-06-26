export default async function handler(req, res) {
  const { code, shop } = req.query;

  if (!code || !shop) {
    return res.status(400).send('Missing parameters');
  }

  const clientId = process.env.SHOPIFY_CLIENT_ID;
  const clientSecret = process.env.SHOPIFY_CLIENT_SECRET;

  try {
    const tokenResponse = await fetch(
      `https://${shop}/admin/oauth/access_token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code: code
        })
      }
    );

    const tokenData = await tokenResponse.json();
    const accessToken = tokenData.access_token;

    if (!accessToken) {
      return res.status(500).send(`
        <html>
          <body style="font-family:sans-serif; padding:40px;">
            <h2>❌ Installation failed</h2>
            <pre>${JSON.stringify(tokenData, null, 2)}</pre>
          </body>
        </html>
      `);
    }

    const shopKey = shop
      .replace('.myshopify.com', '')
      .replace(/-/g, '_')
      .replace(/\./g, '_')
      .toUpperCase();

    return res.status(200).send(`
      <html>
        <body style="font-family:sans-serif; padding:40px; max-width:600px; margin:0 auto;">
          <h2>✅ Installation successful!</h2>
          <p>Store: <strong>${shop}</strong></p>
          <hr/>
          <p>Add this to Vercel Environment Variables:</p>
          <p><strong>Key:</strong></p>
          <code style="background:#f0f0f0; padding:8px 12px; display:block; border-radius:6px; margin:8px 0;">SHOPIFY_TOKEN_${shopKey}</code>
          <p><strong>Value:</strong></p>
          <code style="background:#f0f0f0; padding:8px 12px; display:block; border-radius:6px; margin:8px 0;">${accessToken}</code>
          <hr/>
          <p style="color:green;">Screenshot this page and send to your developer.</p>
        </body>
      </html>
    `);
  } catch (err) {
    return res.status(500).send('Error: ' + err.message);
  }
}
