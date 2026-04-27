import { getRoom, addParticipant, removeParticipant, getParticipant, hasFacilitator, recordVote, setStage, clearVotes, calculateResults, roomSnapshot, deleteRoom, } from '../services/rooms.js';
import { assignName } from '../services/names.js';
import { verifyFacilitatorToken } from '../services/auth.js';
export function registerSocketHandlers(io, socket) {
    socket.on('join', (raw) => {
        if (!isJoinPayload(raw)) {
            socket.emit('error', { message: 'Invalid join payload' });
            return;
        }
        const { roomId, role, token } = raw;
        const room = getRoom(roomId);
        if (!room) {
            socket.emit('error', { message: 'Room not found' });
            socket.disconnect();
            return;
        }
        if (role === 'facilitator') {
            if (!token || !verifyFacilitatorToken(token, roomId)) {
                socket.emit('error', { message: 'Invalid or expired facilitator token' });
                socket.disconnect();
                return;
            }
            if (hasFacilitator(room)) {
                socket.emit('error', { message: 'A facilitator is already in this room' });
                socket.disconnect();
                return;
            }
        }
        let name;
        try {
            name = assignName(room);
        }
        catch (err) {
            console.error(`[join] name pool exhausted in room ${roomId}:`, err.message);
            socket.emit('error', { message: 'Room is full' });
            return;
        }
        addParticipant(room, socket.id, name, role);
        socket.join(roomId);
        socket.emit('room:state', roomSnapshot(room, socket.id));
        socket.to(roomId).emit('participant:joined', { name, role, hasVoted: false });
    });
    socket.on('vote', (raw) => {
        if (!isVotePayload(raw))
            return;
        const entry = getParticipant(socket.id);
        if (!entry)
            return;
        const { room, participant } = entry;
        if (room.stage !== 'voting')
            return;
        const { value } = raw;
        if (!Number.isInteger(value) || value < 1 || value > 5) {
            socket.emit('error', { message: 'Vote value must be an integer between 1 and 5' });
            return;
        }
        recordVote(participant, value);
        io.to(room.id).emit('participant:voted', { name: participant.name, hasVoted: true });
    });
    socket.on('end-voting', () => {
        const entry = getParticipant(socket.id);
        if (!entry)
            return;
        const { room, participant } = entry;
        if (participant.role !== 'facilitator') {
            socket.emit('error', { message: 'Not authorised: only the facilitator can end voting' });
            return;
        }
        if (room.stage !== 'voting')
            return;
        setStage(room, 'review');
        const results = calculateResults(room);
        io.to(room.id).emit('stage:changed', { stage: 'review' });
        io.to(room.id).emit('results', results);
    });
    socket.on('reset', () => {
        const entry = getParticipant(socket.id);
        if (!entry)
            return;
        const { room, participant } = entry;
        if (participant.role !== 'facilitator') {
            socket.emit('error', { message: 'Not authorised: only the facilitator can reset the room' });
            return;
        }
        clearVotes(room);
        setStage(room, 'voting');
        io.to(room.id).emit('stage:changed', { stage: 'voting' });
        io.to(room.id).emit('room:reset', {});
    });
    socket.on('disconnect', () => {
        const entry = getParticipant(socket.id);
        if (!entry)
            return;
        const { room, participant } = entry;
        removeParticipant(room, socket.id);
        socket.to(room.id).emit('participant:left', { name: participant.name });
        if (room.participants.size === 0) {
            deleteRoom(room.id);
        }
    });
}
function isJoinPayload(data) {
    if (typeof data !== 'object' || data === null)
        return false;
    const d = data;
    return (typeof d.roomId === 'string' &&
        (d.role === 'facilitator' || d.role === 'participant') &&
        (d.token === undefined || typeof d.token === 'string'));
}
function isVotePayload(data) {
    if (typeof data !== 'object' || data === null)
        return false;
    return typeof data.value === 'number';
}
