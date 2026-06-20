const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);

app.use(express.static('public')); // Папка з фронтендом

let rooms = {}; 
// Структура кімнати: { roomCode: { hostId, images: [], currentImageIndex: 0, votes: {}, finalTierList: {} } }

// Вага кожної оцінки для підрахунку середнього
const tierWeights = { 'S': 5, 'A': 4, 'B': 3, 'C': 2, 'D': 1, 'F': 0 };
const weightToTier = ['F', 'D', 'C', 'B', 'A', 'S'];

io.on('connection', (socket) => {
    // Створення кімнати хостом
    socket.on('createRoom', (images) => {
        const roomCode = Math.random().toString(36).substring(2, 7).toUpperCase();
        rooms[roomCode] = {
            hostId: socket.id,
            images: images, // Масив URL або base64 картинок
            currentImageIndex: 0,
            votes: {},
            players: new Set()
        };
        socket.join(roomCode);
        socket.emit('roomCreated', roomCode);
    });

    // Вхід гравця в кімнату
    socket.on('joinRoom', ({ roomCode, name }) => {
        if (rooms[roomCode]) {
            socket.join(roomCode);
            rooms[roomCode].players.add(socket.id);
            io.to(roomCode).emit('playerJoined', name);
            // Відправляємо поточну картинку новому гравцю
            socket.emit('nextImage', rooms[roomCode].images[rooms[roomCode].currentImageIndex]);
        } else {
            socket.emit('error', 'Кімнату не знайдено');
        }
    });

    // Гравець проголосував
    socket.on('submitVote', ({ roomCode, vote }) => {
        const room = rooms[roomCode];
        if (room) {
            room.votes[socket.id] = vote;
            
            // Якщо проголосували всі гравці (плюс хост, якщо він грає)
            const totalPlayers = room.players.size + 1; 
            if (Object.keys(room.votes).length >= totalPlayers) {
                calculateAverageAndNext(roomCode);
            }
        }
    });
});

function calculateAverageAndNext(roomCode) {
    const room = rooms[roomCode];
    const votes = Object.values(room.votes);
    
    // Рахуємо середнє значення
    let totalWeight = 0;
    votes.forEach(v => totalWeight += tierWeights[v]);
    const avgWeight = Math.round(totalWeight / votes.length);
    const finalTier = weightToTier[avgWeight];

    const currentImg = room.images[room.currentImageIndex];

    // Очищуємо голоси для наступного раунду
    room.votes = {};
    room.currentImageIndex++;

    if (room.currentImageIndex < room.images.length) {
        io.to(roomCode).emit('roundResult', { image: currentImg, tier: finalTier });
        io.to(roomCode).emit('nextImage', room.images[room.currentImageIndex]);
    } else {
        io.to(roomCode).emit('gameOver', { image: currentImg, tier: finalTier });
    }
}

http.listen(3000, () => console.log('Сервер працює на port 3000'));