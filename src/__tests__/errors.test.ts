import type { Express } from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const TEST_JWT_SECRET = 'test-secret-minimum-32-characters-long';
const validToken = jwt.sign({ sub: 'user-uuid-123', role: 'member' }, TEST_JWT_SECRET, { expiresIn: '1h' });

let app: Express;
let errorSpy: jest.SpyInstance;

beforeAll(() => {
  // Nothing listens on these ports, so every proxied call fails at the network layer.
  process.env.USER_SERVICE_URL = 'http://127.0.0.1:14991';
  process.env.TASK_SERVICE_URL = 'http://127.0.0.1:14992';
  process.env.JWT_SECRET = TEST_JWT_SECRET;

  jest.resetModules();
  app = require('../app').default;
});

beforeEach(() => {
  errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  errorSpy.mockRestore();
});

describe('upstream failure', () => {
  it.each([
    ['GET', '/api/users/u1'],
    ['GET', '/api/tasks'],
  ])('%s %s returns 502 JSON without a stack trace', async (_method, path) => {
    const res = await request(app).get(path).set('Authorization', `Bearer ${validToken}`);

    expect(res.status).toBe(502);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ error: 'upstream_unavailable' });
    expect(res.text).not.toMatch(/TypeError|\bat\s|\/Users\//);
  });

  it('logs the underlying error server-side', async () => {
    await request(app).get('/api/users/u1').set('Authorization', `Bearer ${validToken}`);

    expect(errorSpy).toHaveBeenCalled();
  });
});

describe('client errors keep their own status', () => {
  it('malformed JSON body returns 400 JSON, not 502', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": ');

    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ error: 'bad_request' });
  });
});
