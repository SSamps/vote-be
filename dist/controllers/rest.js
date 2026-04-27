import { Router } from 'express';
import { nanoid } from 'nanoid';
import { createRoom, getRoom } from '../services/rooms.js';
import { signFacilitatorToken } from '../services/auth.js';
export function createRestRouter(io) {
    const router = Router();
    router.get('/health', (_req, res) => {
        res.json({ ok: true });
    });
    router.post('/rooms', (_req, res) => {
        const roomId = nanoid(6);
        createRoom(roomId, () => {
            io.in(roomId).disconnectSockets(true);
            console.log(`Room ${roomId} expired after 2 hours`);
        });
        const token = signFacilitatorToken(roomId);
        res.status(201).json({ roomId, token });
    });
    router.get('/rooms/:roomId', (req, res) => {
        const room = getRoom(req.params.roomId);
        if (!room) {
            res.status(404).json({ error: 'Room not found' });
            return;
        }
        res.json({ roomId: room.id, exists: true });
    });
    return router;
}
