export default async function handler(req, res) {
  const shop = req.query.shop;

  if (!shop) {
    return res.status(400).send('Missing shop parameter');
  }

  const clientId = process.env.SHOPIFY_CLIENT_ID;
  const redirectUri = process.env.REDIRECT_URI;
  const scopes = 'read_orders,read_customers';

  const authUrl = `https://${shop}/admin/oauth/authorize?client_id=${clientId}&scope=${scopes}&redirect_uri=${redirectUri}&response_type=code`;

  return res.redirect(302, authUrl);
}
