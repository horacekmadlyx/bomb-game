const socket = io();


// --------------------------------------------------
// DOM
// --------------------------------------------------

const loginScreen = document.getElementById("loginScreen");
const lobbyScreen = document.getElementById("lobbyScreen");
const gameScreen = document.getElementById("gameScreen");

const nameInput = document.getElementById("nameInput");
const joinButton = document.getElementById("joinButton");

const loginError = document.getElementById("loginError");

const playerList = document.getElementById("playerList");

const roleDisplay = document.getElementById("roleDisplay");
const taskDisplay = document.getElementById("taskDisplay");
const bombTimer = document.getElementById("bombTimer");

const actionHint = document.getElementById("actionHint");

const manualWindow = document.getElementById("manualWindow");
const manualText = document.getElementById("manualText");
const closeManual = document.getElementById("closeManual");

const defuseWindow = document.getElementById("defuseWindow");

const bombCode = document.getElementById("bombCode");
const defuseButton = document.getElementById("defuseButton");

const timingButton = document.getElementById("timingButton");
const buttonIndicator = document.getElementById("buttonIndicator");

const defuseMessage =
    document.getElementById("defuseMessage");

const gameOver =
    document.getElementById("gameOver");

const winnerText =
    document.getElementById("winnerText");

const winnerDescription =
    document.getElementById("winnerDescription");


// --------------------------------------------------
// CANVAS
// --------------------------------------------------

const canvas =
    document.getElementById("gameCanvas");

const ctx =
    canvas.getContext("2d");


// --------------------------------------------------
// GAME DATA
// --------------------------------------------------

let myId = null;

let game = {
    players: [],
    tasks: [],
    manual: null,
    bomb: null,
    gameState: "lobby",
    bombTimeLeft: 0
};

let keys = {};

let selectedCable = null;

let buttonPosition = 0;

let buttonDirection = 1;

let buttonInterval = null;


// --------------------------------------------------
// JOIN
// --------------------------------------------------

joinButton.addEventListener("click", () => {

    const name =
        nameInput.value.trim();

    if (!name) {
        loginError.textContent =
            "Zadej svoje jméno.";

        return;
    }

    socket.emit("joinGame", name);
});


socket.on("joined", data => {

    myId = data.id;

    loginScreen.classList.add("hidden");

    lobbyScreen.classList.remove("hidden");
});


socket.on("joinError", message => {

    loginError.textContent = message;
});


// --------------------------------------------------
// GAME STATE
// --------------------------------------------------

socket.on("gameState", state => {

    game = state;

    updateInterface();

    render();
});


// --------------------------------------------------
// INPUT
// --------------------------------------------------

document.addEventListener("keydown", event => {

    keys[event.key.toLowerCase()] = true;

    if (event.key === "e") {
        performAction();
    }
});


document.addEventListener("keyup", event => {

    keys[event.key.toLowerCase()] = false;
});


// --------------------------------------------------
// MOVEMENT
// --------------------------------------------------

setInterval(() => {

    if (game.gameState !== "playing")
        return;

    const player = getMe();

    if (!player || !player.alive)
        return;

    const movement = {

        up: keys["w"] || keys["arrowup"],

        down: keys["s"] || keys["arrowdown"],

        left: keys["a"] || keys["arrowleft"],

        right: keys["d"] || keys["arrowright"]
    };

    if (
        movement.up ||
        movement.down ||
        movement.left ||
        movement.right
    ) {

        socket.emit("move", movement);
    }

}, 50);


// --------------------------------------------------
// PLAYER
// --------------------------------------------------

function getMe() {

    return game.players.find(
        player => player.id === myId
    );
}


// --------------------------------------------------
// ACTION
// --------------------------------------------------

function performAction() {

    const me = getMe();

    if (!me || !me.alive)
        return;


    // BOMBER

    if (me.role === "bomber") {

        const crew =
            game.players.find(
                player =>
                    player.role === "crew" &&
                    player.alive &&
                    distance(me, player) < 80
            );

        if (crew) {

            socket.emit(
                "eliminate",
                crew.id
            );

            return;
        }


        if (
            game.bomb &&
            !game.bomb.active
        ) {

            socket.emit("activateBomb");

            return;
        }
    }


    // CREW

    if (me.role === "crew") {

        // Task

        const task =
            game.tasks.find(
                task =>
                    !task.completed &&
                    distance(me, task) < 80
            );

        if (task) {

            startTask(task);

            return;
        }


        // Manual

        if (
            game.manual &&
            !game.manual.found &&
            distance(me, game.manual) < 80
        ) {

            socket.emit("findManual");

            return;
        }


        // Bomb

        if (
            game.bomb &&
            game.bomb.active &&
            distance(me, game.bomb) < 80
        ) {

            socket.emit("pickUpBomb");

            return;
        }
    }
}


function distance(a, b) {

    return Math.hypot(
        a.x - b.x,
        a.y - b.y
    );
}


// --------------------------------------------------
// TASK
// --------------------------------------------------

function startTask(task) {

    let message = "";

    if (task.type === "wires") {

        message =
            "🔌 Připoj správné kabely.";

    }

    if (task.type === "code") {

        message =
            "🔢 Zadej bezpečnostní kód.";

    }

    if (task.type === "switch") {

        message =
            "🎛️ Nastav všechny páčky.";

    }

    if (task.type === "repair") {

        message =
            "🔧 Oprav zařízení.";

    }


    const success =
        confirm(
            `${message}\n\nStiskni OK pro dokončení tasku.`
        );

    if (success) {

        socket.emit(
            "completeTask",
            task.id
        );
    }
}


// --------------------------------------------------
// MANUAL
// --------------------------------------------------

closeManual.addEventListener("click", () => {

    manualWindow.classList.add("hidden");
});


function showManual() {

    if (!game.bomb ||
        !game.bomb.defuseData) {

        return;
    }

    const data =
        game.bomb.defuseData;

    manualText.innerHTML = `
        <h3>BOMB MODEL X-17</h3>

        <p>
            ✂️ Přestřihni:
            <b>${data.correctCable.toUpperCase()}</b>
        </p>

        <p>
            🔘 Stiskni tlačítko
            v zelené zóně.
        </p>

        <p>
            🔢 Kód:
            <b>${data.code}</b>
        </p>
    `;

    manualWindow.classList.remove("hidden");
}


// --------------------------------------------------
// BOMB FOUND
// --------------------------------------------------

socket.on("bombFound", data => {

    startDefuse(data.defuseData);
});


// --------------------------------------------------
// DEFUSE
// --------------------------------------------------

function startDefuse(data) {

    selectedCable = null;

    bombCode.value = "";

    defuseMessage.textContent =
        "Vyber správný kabel.";

    defuseWindow.classList.remove("hidden");

    startButtonAnimation();
}


document.querySelectorAll(
    "#cables button"
).forEach(button => {

    button.addEventListener("click", () => {

        selectedCable =
            button.dataset.cable;

        document.querySelectorAll(
            "#cables button"
        ).forEach(btn => {

            btn.style.outline = "none";

        });

        button.style.outline =
            "3px solid white";

        defuseMessage.textContent =
            `Vybraný kabel: ${selectedCable}`;
    });
});


function startButtonAnimation() {

    if (buttonInterval)
        clearInterval(buttonInterval);

    buttonPosition = 0;
    buttonDirection = 1;

    buttonInterval = setInterval(() => {

        buttonPosition +=
            buttonDirection * 2;

        if (buttonPosition >= 100) {
            buttonPosition = 100;
            buttonDirection = -1;
        }

        if (buttonPosition <= 0) {
            buttonPosition = 0;
            buttonDirection = 1;
        }

        buttonIndicator.style.left =
            `${buttonPosition}%`;

    }, 30);
}


timingButton.addEventListener("click", () => {

    const good =
        buttonPosition >= 40 &&
        buttonPosition <= 60;

    if (good) {

        defuseMessage.textContent =
            "✅ Správný moment!";

    } else {

        defuseMessage.textContent =
            "❌ Špatný moment!";
    }

    timingButton.dataset.good =
        good ? "true" : "false";
});


defuseButton.addEventListener("click", () => {

    if (!selectedCable) {

        defuseMessage.textContent =
            "Vyber kabel.";

        return;
    }

    if (!timingButton.dataset.good) {

        defuseMessage.textContent =
            "Nejdříve stiskni tlačítko.";

        return;
    }

    socket.emit("defuseBomb", {

        cable: selectedCable,

        code: bombCode.value,

        button: buttonPosition
    });
});


socket.on("defuseResult", result => {

    defuseMessage.textContent =
        result.message;

    if (result.success) {

        clearInterval(buttonInterval);

        setTimeout(() => {

            defuseWindow.classList.add("hidden");

        }, 1500);
    }
});


// --------------------------------------------------
// INTERFACE
// --------------------------------------------------

function updateInterface() {

    if (game.gameState === "lobby") {

        lobbyScreen.classList.remove("hidden");

        gameScreen.classList.add("hidden");

        updateLobby();

        return;
    }


    lobbyScreen.classList.add("hidden");

    gameScreen.classList.remove("hidden");


    const me = getMe();

    if (me) {

        if (me.role === "bomber") {

            roleDisplay.textContent =
                "💣 BOMBER";

        } else {

            roleDisplay.textContent =
                "👨‍🚀 CREW";
        }


        taskDisplay.textContent =
            `TASKY: ${me.tasksCompleted} / ${game.tasks.length}`;

        if (me.hasDefuseKit) {

            actionHint.textContent =
                "🧰 MÁŠ DEFUSE KIT";

        } else {

            actionHint.textContent =
                "WASD = pohyb | E = akce";
        }
    }


    if (
        game.bomb &&
        game.bomb.active
    ) {

        bombTimer.textContent =
            `💣 ${game.bombTimeLeft}s`;

    } else {

        bombTimer.textContent =
            "💣 ---";
    }


    if (
        game.manual &&
        game.manual.found &&
        me &&
        me.role === "crew"
    ) {

        actionHint.textContent +=
            " | 📖 E = manuál";
    }


    if (
        game.gameState === "crew_win"
    ) {

        showGameOver(
            "👨‍🚀 CREW VYHRÁL",
            "Crew splnil svůj úkol nebo zneškodnil bombu."
        );

    }


    if (
        game.gameState === "bomber_win"
    ) {

        showGameOver(
            "💣 BOMBER VYHRÁL",
            "Crew nedokázal zastavit bombu."
        );
    }
}


function updateLobby() {

    playerList.innerHTML = "";

    game.players.forEach(player => {

        const element =
            document.createElement("div");

        element.className =
            "playerLobby";

        element.textContent =
            `👤 ${player.name}`;

        playerList.appendChild(element);
    });
}


// --------------------------------------------------
// GAME OVER
// --------------------------------------------------

function showGameOver(title, description) {

    winnerText.textContent = title;

    winnerDescription.textContent =
        description;

    gameOver.classList.remove("hidden");
}


// --------------------------------------------------
// RENDER
// --------------------------------------------------

function render() {

    ctx.clearRect(
        0,
        0,
        canvas.width,
        canvas.height
    );


    drawMap();

    drawTasks();

    drawManual();

    drawBomb();

    drawPlayers();
}


function drawMap() {

    ctx.fillStyle = "#111b24";

    ctx.fillRect(
        0,
        0,
        canvas.width,
        canvas.height
    );


    // MÍSTNOSTI

    const rooms = [

        {
            x: 40,
            y: 40,
            w: 330,
            h: 250,
            name: "WORKSHOP"
        },

        {
            x: 430,
            y: 40,
            w: 330,
            h: 250,
            name: "CONTROL ROOM"
        },

        {
            x: 830,
            y: 40,
            w: 330,
            h: 250,
            name: "LABORATORY"
        },

        {
            x: 40,
            y: 390,
            w: 330,
            h: 250,
            name: "STORAGE"
        },

        {
            x: 430,
            y: 390,
            w: 330,
            h: 250,
            name: "HALLWAY"
        },

        {
            x: 830,
            y: 390,
            w: 330,
            h: 250,
            name: "SECURITY"
        }
    ];


    rooms.forEach(room => {

        ctx.fillStyle = "#18232e";

        ctx.fillRect(
            room.x,
            room.y,
            room.w,
            room.h
        );

        ctx.strokeStyle = "#334758";

        ctx.lineWidth = 3;

        ctx.strokeRect(
            room.x,
            room.y,
            room.w,
            room.h
        );


        ctx.fillStyle = "#718396";

        ctx.font = "14px Arial";

        ctx.fillText(
            room.name,
            room.x + 15,
            room.y + 25
        );
    });
}


// --------------------------------------------------
// TASKS
// --------------------------------------------------

function drawTasks() {

    game.tasks.forEach(task => {

        ctx.beginPath();

        ctx.arc(
            task.x,
            task.y,
            18,
            0,
            Math.PI * 2
        );

        ctx.fillStyle =
            task.completed
                ? "#2ecc71"
                : "#e6b93f";

        ctx.fill();


        ctx.fillStyle = "#ffffff";

        ctx.font = "12px Arial";

        ctx.textAlign = "center";

        ctx.fillText(
            task.completed ? "✓" : "!",
            task.x,
            task.y + 5
        );

        ctx.textAlign = "left";
    });
}


// --------------------------------------------------
// MANUAL
// --------------------------------------------------

function drawManual() {

    if (!game.manual)
        return;

    if (game.manual.found)
        return;


    ctx.fillStyle = "#d9c38c";

    ctx.fillRect(
        game.manual.x - 15,
        game.manual.y - 12,
        30,
        24
    );


    ctx.fillStyle = "#332d20";

    ctx.font = "16px Arial";

    ctx.fillText(
        "📖",
        game.manual.x - 9,
        game.manual.y + 6
    );
}


// --------------------------------------------------
// BOMB
// --------------------------------------------------

function drawBomb() {

    if (!game.bomb)
        return;

    if (!game.bomb.active)
        return;


    ctx.beginPath();

    ctx.arc(
        game.bomb.x,
        game.bomb.y,
        25,
        0,
        Math.PI * 2
    );

    ctx.fillStyle = "#151515";

    ctx.fill();

    ctx.strokeStyle = "#ff3e3e";

    ctx.lineWidth = 3;

    ctx.stroke();


    ctx.font = "24px Arial";

    ctx.fillText(
        "💣",
        game.bomb.x - 13,
        game.bomb.y + 8
    );
}


// --------------------------------------------------
// PLAYERS
// --------------------------------------------------

function drawPlayers() {

    game.players.forEach(player => {

        if (!player.alive)
            return;


        ctx.beginPath();

        ctx.arc(
            player.x,
            player.y,
            20,
            0,
            Math.PI * 2
        );


        if (player.id === myId) {

            ctx.fillStyle = "#4aa3ff";

        } else {

            ctx.fillStyle = "#e8edf2";
        }


        ctx.fill();


        ctx.strokeStyle = "#000";

        ctx.lineWidth = 3;

        ctx.stroke();


        ctx.fillStyle = "#fff";

        ctx.font = "12px Arial";

        ctx.textAlign = "center";

        ctx.fillText(
            player.name,
            player.x,
            player.y - 28
        );


        ctx.textAlign = "left";
    });
}


// --------------------------------------------------
// RENDER LOOP
// --------------------------------------------------

function loop() {

    render();

    requestAnimationFrame(loop);
}

loop();