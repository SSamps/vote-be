export const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const rooms = new Map();
export function createRoom(roomId, onExpire) {
    const expiryTimer = setTimeout(() => {
        rooms.delete(roomId);
        onExpire();
    }, ROOM_TTL_MS);
    const room = { id: roomId, stage: 'voting', participants: new Map(), expiryTimer };
    rooms.set(roomId, room);
    return room;
}
export function getRoom(roomId) {
    return rooms.get(roomId) ?? null;
}
export function deleteRoom(roomId) {
    const room = rooms.get(roomId);
    if (room) {
        clearTimeout(room.expiryTimer);
        rooms.delete(roomId);
    }
}
export function addParticipant(room, socketId, name, role) {
    room.participants.set(socketId, { socketId, name, role, vote: null });
}
export function removeParticipant(room, socketId) {
    room.participants.delete(socketId);
}
export function getParticipant(socketId) {
    for (const room of rooms.values()) {
        const participant = room.participants.get(socketId);
        if (participant)
            return { room, participant };
    }
    return null;
}
export function hasFacilitator(room) {
    return [...room.participants.values()].some(p => p.role === 'facilitator');
}
export function recordVote(participant, value) {
    participant.vote = value;
}
export function setStage(room, stage) {
    room.stage = stage;
}
export function clearVotes(room) {
    for (const participant of room.participants.values()) {
        participant.vote = null;
    }
}
export function calculateResults(room) {
    const votes = [...room.participants.values()]
        .map(p => p.vote)
        .filter((v) => v !== null);
    if (votes.length === 0)
        return { average: null, count: 0 };
    const sum = votes.reduce((acc, v) => acc + v, 0);
    const average = Math.round((sum / votes.length) * 10) / 10;
    return { average, count: votes.length };
}
export function roomSnapshot(room, mySocketId) {
    const me = room.participants.get(mySocketId);
    if (!me)
        throw new Error(`Socket ${mySocketId} not found in room ${room.id}`);
    const participants = [...room.participants.values()].map(p => ({
        name: p.name,
        role: p.role,
        hasVoted: p.vote !== null,
    }));
    return { roomId: room.id, stage: room.stage, myName: me.name, myRole: me.role, participants };
}
