const https = require('https');
const crypto = require('crypto');

function requestHttps(options, postData) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS'
      },
      body: ''
    };
  }

  try {
    const { authKey, prompt, systemPrompt } = JSON.parse(event.body || '{}');
    if (!authKey || !prompt) {
      return { statusCode: 400, body: JSON.stringify({ error: 'Не передан ключ или текст запроса' }) };
    }

    const rqUid = crypto.randomUUID();
    const tokenPayload = 'scope=GIGACHAT_API_PERS';
    const tokenRes = await requestHttps(
      {
        hostname: 'ngw.devices.sberbank.ru',
        port: 9443,
        path: '/api/v2/oauth',
        method: 'POST',
        rejectUnauthorized: false,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          RqUID: rqUid,
          Authorization: `Basic ${authKey}`,
          'Content-Length': Buffer.byteLength(tokenPayload)
        }
      },
      tokenPayload
    );

    const tokenJson = JSON.parse(tokenRes.body || '{}');
    if (!tokenJson.access_token) {
      return {
        statusCode: 401,
        body: JSON.stringify({ error: 'Ошибка авторизации Сбера: ' + (tokenJson.message || tokenRes.body) })
      };
    }

    const chatPayload = JSON.stringify({
      model: 'GigaChat',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: prompt }
      ],
      temperature: 0.2
    });

    const chatRes = await requestHttps(
      {
        hostname: 'gigachat.devices.sberbank.ru',
        port: 443,
        path: '/api/v1/chat/completions',
        method: 'POST',
        rejectUnauthorized: false,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${tokenJson.access_token}`,
          'Content-Length': Buffer.byteLength(chatPayload)
        }
      },
      chatPayload
    );

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: chatRes.body
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message })
    };
  }
};
