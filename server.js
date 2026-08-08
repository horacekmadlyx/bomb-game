const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));

const PORT = 3000;

const MAX_PLAYERS = 3;

let players = {};
let gameState = "lobby";

let bomb = null;
let manual = null;

let bombTimer = null;
let bombTimeLeft = 0;

const MAP_WIDTH = 1200;
const MAP_HEIGHT = 700;

const spawnPositions = [
    { x: 150, y: 150 },
    { x: 1050, y: 150 },
    { x: 600, y: 550 }
];

const taskPositions = [
    { id: "task1", x: 250, y: 250, type: "wires" },
    { id: "task2", x: 950, y: 250, type: "code" },
    { id: "task3", x: 300, y: 550, type: "switch" },
    { id: "task4", x: 850, y: 550, type: "repair" }
];

let tasks = [];

function randomId() {
    return Math.random().toString(36).substring(2, 10);
}

function resetGame() {
    gameState = "playing";

    bomb = null;
    manual = null;

    if (bombTimer) {
        clearInterval(bombTimer);
        bombTimer = null;
    }

    tasks = taskPositions.map(task => ({
        ...task,
        completed: false
    }));

    const ids = Object.keys(players);

    ids.forEach((id, index) => {
        players[id].alive = true;
        players[id].role = null;
        players[id].tasksCompleted = 0;
        players[id].hasDefuseKit = false;

        players[id].x = spawnPositions[index].x;
        players[id].y = spawnPositions[index].y;
    });

    // Náhodný Bombář
    const bomberIndex = Math.floor(Math.random() * ids.length);

    ids.forEach((id, index) => {
        players[id].role =
            index === bomberIndex ? "bomber" : "crew";
    });

    // Manuál je někde na mapě
    manual = {
        x: randomPosition().x,
        y: randomPosition().y,
        found: false
    };

    // Bomba zatím není aktivní
    bomb = {
        active: false,
        x: null,
        y: null,
        defuseData: null
    };

    broadcastGame();
}

function randomPosition() {
    return {
        x: Math.floor(Math.random() * (MAP_WIDTH - 200)) + 100,
        y: Math.floor(Math.random() * (MAP_HEIGHT - 200)) + 100
    };
}

function activateBomb(bomberId) {
    if (!bomb || bomb.active) return;

    const position = randomPosition();

    bomb.active = true;
    bomb.x = position.x;
    bomb.y = position.y;

    bomb.defuseData = generateBomb();

    bombTimeLeft = 90;

    console.log("BOMBA AKTIVOVÁNA");

    bombTimer = setInterval(() => {
        bombTimeLeft--;

        if (bombTimeLeft <= 0) {
            explodeBomb();
        }

        broadcastGame();
    }, 1000);

    broadcastGame();
}

function generateBomb() {
    const cableColors = [
        "red",
        "blue",
        "green",
        "yellow"
    ];

    const correctCable =
        cableColors[Math.floor(Math.random() * cableColors.length)];

    const code =
        Math.floor(1000 + Math.random() * 9000).toString();

    return {
        correctCable,
        code,

        buttonZone: {
            min: 40,
            max: 60
        }
    };
}

function explodeBomb() {
    if (bombTimer) {
        clearInterval(bombTimer);
        bombTimer = null;
    }

    gameState = "bomber_win";

    broadcastGame();

    setTimeout(() => {
        if (Object.keys(players).length === 3) {
            resetGame();
        }
    }, 5000);
}

function crewWin() {
    if (bombTimer) {
        clearInterval(bombTimer);
        bombTimer = null;
    }

    gameState = "crew_win";

    broadcastGame();

    setTimeout(() => {
        if (Object.keys(players).length === 3) {
            resetGame();
        }
    }, 5000);
}

function checkCrewAlive() {
    const crew = Object.values(players)
        .filter(p => p.role === "crew");

    const aliveCrew = crew.filter(p => p.alive);

    if (aliveCrew.length === 1) {
        aliveCrew[0].hasDefuseKit = true;
    }

    if (aliveCrew.length === 0) {
        gameState = "bomber_win";
        broadcastGame();
    }
}

function allTasksCompleted() {
    return tasks.every(task => task.completed);
}

function publicPlayer(player) {
    return {
        id: player.id,
        name: player.name,
        x: player.x,
        y: player.y,
        alive: player.alive,
        role: player.role,
        tasksCompleted: player.tasksCompleted,
        hasDefuseKit: player.hasDefuseKit
    };
}

function broadcastGame() {
    const data = {
        gameState,

        players: Object.values(players).map(publicPlayer),

        tasks,

        manual: manual
            ? {
                x: manual.x,
                y: manual.y,
                found: manual.found
            }
            : null,

        bomb: bomb
            ? {
                active: bomb.active,
                x: bomb.x,
                y: bomb.y,
                defuseData:
                    bomb.active
                        ? bomb.defuseData
                        : null
            }
            : null,

        bombTimeLeft
    };

    io.emit("gameState", data);
}

io.on("connection", socket => {
    console.log("Player connected:", socket.id);

    socket.on("joinGame", name => {

        if (Object.keys(players).length >= MAX_PLAYERS) {
            socket.emit("joinError", "Hra je plná.");
            return;
        }

        if (gameState !== "lobby") {
            socket.emit("joinError", "Hra už probíhá.");
            return;
        }

        const index = Object.keys(players).length;

        players[socket.id] = {
            id: socket.id,
            name: name || `Player ${index + 1}`,

            x: spawnPositions[index].x,
            y: spawnPositions[index].y,

            alive: true,
            role: null,

            tasksCompleted: 0,
            hasDefuseKit: false
        };

        socket.emit("joined", {
            id: socket.id
        });

        broadcastGame();

        if (Object.keys(players).length === MAX_PLAYERS) {
            resetGame();
        }
    });

    socket.on("move", data => {
        const player = players[socket.id];

        if (!player) return;
        if (!player.alive) return;
        if (gameState !== "playing") return;

        const speed = 5;

        if (data.up) player.y -= speed;
        if (data.down) player.y += speed;
        if (data.left) player.x -= speed;
        if (data.right) player.x += speed;

        player.x = Math.max(
            30,
            Math.min(MAP_WIDTH - 30, player.x)
        );

        player.y = Math.max(
            30,
            Math.min(MAP_HEIGHT - 30, player.y)
        );

        broadcastGame();
    });

    socket.on("activateBomb", () => {
        const player = players[socket.id];

        if (!player) return;
        if (player.role !== "bomber") return;
        if (!player.alive) return;

        activateBomb(socket.id);
    });

    socket.on("completeTask", taskId => {
        const player = players[socket.id];

        if (!player) return;
        if (player.role !== "crew") return;
        if (!player.alive) return;

        const task = tasks.find(t => t.id === taskId);

        if (!task) return;
        if (task.completed) return;

        const distance = Math.hypot(
            player.x - task.x,
            player.y - task.y
        );

        if (distance > 80) return;

        task.completed = true;
        player.tasksCompleted++;

        if (allTasksCompleted()) {
            crewWin();
        }

        broadcastGame();
    });

    socket.on("findManual", () => {
        const player = players[socket.id];

        if (!player) return;
        if (!player.alive) return;
        if (player.role !== "crew") return;

        if (!manual) return;

        const distance = Math.hypot(
            player.x - manual.x,
            player.y - manual.y
        );

        if (distance > 80) return;

        manual.found = true;

        broadcastGame();
    });

    socket.on("pickUpBomb", () => {
        const player = players[socket.id];

        if (!player) return;
        if (!player.alive) return;
        if (player.role !== "crew") return;

        if (!bomb || !bomb.active) return;

        const distance = Math.hypot(
            player.x - bomb.x,
            player.y - bomb.y
        );

        if (distance > 80) return;

        socket.emit("bombFound", {
            defuseData: bomb.defuseData
        });
    });

    socket.on("defuseBomb", data => {
        const player = players[socket.id];

        if (!player) return;
        if (!player.alive) return;
        if (player.role !== "crew") return;
        if (!player.hasDefuseKit) return;

        if (!bomb || !bomb.active) return;

        if (!manual || !manual.found) {
            socket.emit(
                "defuseResult",
                {
                    success: false,
                    message: "Neznáš postup z manuálu!"
                }
            );

            return;
        }

        const correct =
            data.cable === bomb.defuseData.correctCable &&
            data.code === bomb.defuseData.code &&
            data.button >= bomb.defuseData.buttonZone.min &&
            data.button <= bomb.defuseData.buttonZone.max;

        if (correct) {

            if (bombTimer) {
                clearInterval(bombTimer);
                bombTimer = null;
            }

            bomb.active = false;

            socket.emit("defuseResult", {
                success: true,
                message: "Bomba byla zneškodněna!"
            });

            crewWin();

        } else {

            socket.emit("defuseResult", {
                success: false,
                message: "ŠPATNÝ POSTUP!"
            });

            explodeBomb();
        }
    });

    socket.on("eliminate", targetId => {
        const player = players[socket.id];

        if (!player) return;
        if (player.role !== "bomber") return;
        if (!player.alive) return;

        const target = players[targetId];

        if (!target) return;
        if (target.role !== "crew") return;
        if (!target.alive) return;

        const distance = Math.hypot(
            player.x - target.x,
            player.y - target.y
        );

        if (distance > 70) return;

        target.alive = false;

        checkCrewAlive();

        broadcastGame();
    });

    socket.on("disconnect", () => {
        console.log("Player disconnected:", socket.id);

        delete players[socket.id];

        if (Object.keys(players).length < MAX_PLAYERS) {
            gameState = "lobby";

            if (bombTimer) {
                clearInterval(bombTimer);
                bombTimer = null;
            }
        }

        broadcastGame();
    });
});



server.listen(PORT, "0.0.0.0", () => {
    console.log(`Bomb Game server běží na portu ${PORT}`);
});