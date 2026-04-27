import { createApp } from './app.js';
const { server } = createApp();
const port = process.env.PORT ?? 3000;
server.listen(port, () => console.log(`Listening on port ${port}`));
