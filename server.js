const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let history = []; 
let secondsRemaining = 300; // 5 मिनिट टायमर
let timerInterval = null;
let manualNumber = null; 

let totalRecords = {};
let dailyTotalCollected = 0;
let dailyTotalWinning = 0;
let dailyNetBalance = 0;

function resetBets() {
    for (let i = 0; i <= 12; i++) {
        totalRecords[i] = 0;
    }
}
resetBets();

function startTimer() {
    if (timerInterval) clearInterval(timerInterval);
    secondsRemaining = 300; 
    manualNumber = null; 
    
    resetBets();
    io.emit('totalsUpdate', totalRecords);
    io.emit('timer', secondsRemaining);
    io.emit('roundStarted');

    timerInterval = setInterval(() => {
        secondsRemaining--;
        io.emit('timer', secondsRemaining);
        
        if (secondsRemaining <= 0) {
            clearInterval(timerInterval);

            let result;
            if (manualNumber !== null && manualNumber >= 0 && manualNumber <= 12) {
                result = manualNumber;
            } else {
                let minBet = Infinity;
                for (let i = 0; i <= 12; i++) {
                    if (totalRecords[i] < minBet) minBet = totalRecords[i];
                }
                let candidates = [];
                for (let i = 0; i <= 12; i++) {
                    if (totalRecords[i] === minBet) candidates.push(i);
                }
                result = candidates[Math.floor(Math.random() * candidates.length)];
            }

            // Accounting Logic
            let roundTotalBet = 0;
            for (let i = 0; i <= 12; i++) { roundTotalBet += totalRecords[i]; }
            let roundWinning = totalRecords[result] * 10; 

            dailyTotalCollected += roundTotalBet;
            dailyTotalWinning += roundWinning;
            dailyNetBalance = dailyTotalCollected - dailyTotalWinning;

            io.emit('accountingUpdate', {
                collected: dailyTotalCollected,
                winning: dailyTotalWinning,
                balance: dailyNetBalance
            });

            io.emit('spin', result);

            setTimeout(() => {
                const now = new Date();
                const dateStr = now.toLocaleDateString('en-GB');
                const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
                
                history.unshift({ num: result, date: dateStr, time: timeStr });
                if (history.length > 10) history.pop();
                io.emit('history', history);

                setTimeout(() => {
                    startTimer();
                }, 5000);
            }, 20000); 
        }
    }, 1000);
}

app.post('/api/save', (req, res) => {
    const { data } = req.body;
    for (let key in data) { totalRecords[key] += parseFloat(data[key]); }
    io.emit('totalsUpdate', totalRecords);
    res.json({ success: true });
});

app.post('/api/reset-round', (req, res) => {
    resetBets();
    io.emit('totalsUpdate', totalRecords);
    res.json({ success: true });
});

app.post('/api/set-manual', (req, res) => {
    manualNumber = parseInt(req.body.number);
    res.json({ success: true, message: `Manual number ${manualNumber} set!` });
});

app.post('/api/reset-accounting', (req, res) => {
    dailyTotalCollected = 0; dailyTotalWinning = 0; dailyNetBalance = 0;
    io.emit('accountingUpdate', { collected: dailyTotalCollected, winning: dailyTotalWinning, balance: dailyNetBalance });
    res.json({ success: true });
});

io.on('connection', (socket) => {
    socket.emit('timer', secondsRemaining);
    socket.emit('history', history);
    socket.emit('totalsUpdate', totalRecords);
    socket.emit('accountingUpdate', { collected: dailyTotalCollected, winning: dailyTotalWinning, balance: dailyNetBalance });
});

const PORT = 3000;
startTimer();
server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});