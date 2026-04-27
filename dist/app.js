import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { createRestRouter } from './controllers/rest.js';
import { registerSocketHandlers } from './controllers/socket.js';
export function createApp() {
    const app = express();
    const server = createServer(app);
    const io = new Server(server, {
        cors: {
            origin: process.env.CORS_ORIGIN,
            methods: ['GET', 'POST'],
        },
    });
    app.use(cors({ origin: process.env.CORS_ORIGIN }));
    app.use(express.json());
    app.use('/', createRestRouter(io));
    io.on('connection', socket => registerSocketHandlers(io, socket));
    return { app, io, server };
}
