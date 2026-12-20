// A stand-in for the model service, so the browser tests exercise the AI features without a key, a cost or a
// network call. It answers by the shape of the schema it is asked to fill.
import { createServer } from 'node:http';

const answers = {
  clientFirstName: () => ({ clientFirstName: 'Nina', clientLastName: 'Alvarez', email: 'nina@example.test', phone: '555-0100', eventName: 'Alvarez Anniversary', eventType: '', eventDate: '2027-06-12', guestCount: '80', brideName: '', groomName: '', venueName: 'Harbor Hall', venueAddress: '', venueCity: 'Red Bank', venueState: 'NJ', notes: 'Wants a trio.' }),
  body: () => ({ subject: 'Re: your event', body: 'Hi Casey,\n\nThanks for your note.\n\nE2E Events' }),
  sets: () => ({ sets: [{ name: 'Dinner set', songNumbers: [1, 2] }], note: 'Built one set.' }),
  items: () => ({ items: [{ type: 'load_in', time: '16:00', name: 'Load in', details: '' }, { type: 'set', time: '19:00', name: 'First set', details: '' }] }),
  findings: () => ({ findings: [{ severity: 'check', text: 'No travel expense is recorded.' }] }),
  summary: () => ({ summary: 'Start with the unsigned contract.' }),
  intent: () => ({ intent: 'question', summary: 'Asks about arrival time.' }),
};

createServer((req, res) => {
  let raw = '';
  req.on('data', (chunk) => { raw += chunk; });
  req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.method !== 'POST') return res.end('{"ok":true}');
    const properties = Object.keys(JSON.parse(raw).output_config.format.schema.properties);
    const key = Object.keys(answers).find((name) => properties.includes(name));
    res.end(JSON.stringify({ id: 'msg_test', type: 'message', role: 'assistant', model: 'test', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(answers[key]()) }], usage: { input_tokens: 1, output_tokens: 1 } }));
  });
}).listen(4200, '127.0.0.1');
