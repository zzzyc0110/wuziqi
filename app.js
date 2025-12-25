(() => {
  /** =========================
   * State
   * ========================= */
  const state = {
    size: 15,
    cell: 34,
    padding: 28,
    boardColor: "#e7c27d",
    lineColor: "#2f2f2f",
    showCoords: true,
    showStar: true,
    snapAssist: true,
    soundOn: true,

    firstPlayer: "B", // B black, W white (由 humanSide 自动同步)
    grid: [], // 0 empty, 1 black, 2 white
    moves: [], // {x,y,p} p:1|2
    stepIndex: 0, // current playback step
    finished: false,
    winner: 0,

    // AI
    aiEnabled: true,
    humanSide: "B", // B/W
    aiDepth: 2
  };

  /** =========================
   * DOM
   * ========================= */
  const $ = (id) => document.getElementById(id);

  const canvas = $("boardCanvas");
  const ctx = canvas.getContext("2d");

  const elBoardSize = $("boardSize");
  const elCellSize = $("cellSize");
  const elCellSizeVal = $("cellSizeVal");
  const elBoardColor = $("boardColor");
  const elLineColor = $("lineColor");
  const elShowCoords = $("showCoords");
  const elShowStar = $("showStar");
  const elSoundOn = $("soundOn");
  const elFirstPlayer = $("firstPlayer");
  const elSnapAssist = $("snapAssist");

  // AI DOM（新增）
  const elAiEnabled = $("aiEnabled");
  const elHumanSide = $("humanSide");
  const elAiDepth = $("aiDepth");

  const elTurnText = $("turnText");
  const elStatusText = $("statusText");
  const elMoveCountText = $("moveCountText");
  const elLastMoveText = $("lastMoveText");
  const elWinnerText = $("winnerText");

  const btnUndo = $("btnUndo");
  const btnRestart = $("btnRestart");
  const btnExport = $("btnExport");
  const fileImport = $("fileImport");

  const movesList = $("movesList");
  const rawJson = $("rawJson");
  const btnApplyRaw = $("btnApplyRaw");

  /** =========================
   * Utils
   * ========================= */
  function playerName(p){
    return p === 1 ? "黑" : "白";
  }
  function nextPlayer(p){
    return p === 1 ? 2 : 1;
  }
  function sideToP(side){ return side === "B" ? 1 : 2; }
  function pToSide(p){ return p === 1 ? "B" : "W"; }

  function coordLabel(n){
    const letters = "ABCDEFGHJKLMNOPQRSTUVWXYZ"; // skip I
    return letters[(n-1) % letters.length] || "?";
  }
  function xyToHuman(x, y){
    return `${coordLabel(x+1)}${y+1}`;
  }

  function makeGrid(size){
    const g = new Array(size);
    for(let y=0;y<size;y++) g[y] = new Array(size).fill(0);
    return g;
  }

  function beep(){
    if(!state.soundOn) return;
    try{
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "sine";
      o.frequency.value = 660;
      g.gain.value = 0.04;
      o.connect(g); g.connect(ac.destination);
      o.start();
      setTimeout(() => { o.stop(); ac.close(); }, 60);
    }catch(_){}
  }

  function isHumanTurn(){
    if(!state.aiEnabled) return true;
    const p = getCurrentPlayer();
    return p === sideToP(state.humanSide);
  }
  function aiPlayer(){
    return nextPlayer(sideToP(state.humanSide));
  }

  /** =========================
   * Init & Reset
   * ========================= */
  function resetGame(){
    state.grid = makeGrid(state.size);
    state.moves = [];
    state.stepIndex = 0;
    state.finished = false;
    state.winner = 0;
    applyCanvasSize();
    renderAll();
    renderMoves();
    syncInfo();

    // 如果是 AI 先手（玩家执白），自动走一步
    maybeAIMove();
  }

  function applyCanvasSize(){
    const w = state.padding * 2 + (state.size - 1) * state.cell;
    canvas.width = w;
    canvas.height = w;
  }

  /** =========================
   * Rendering
   * ========================= */
  function renderAll(){
    drawBoard();
    drawPiecesUpTo(state.stepIndex);
    drawLastMarker();
  }

  function drawBoard(){
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = state.boardColor;
    ctx.fillRect(0,0,canvas.width,canvas.height);

    ctx.strokeStyle = state.lineColor;
    ctx.lineWidth = 1;

    for(let i=0;i<state.size;i++){
      const x = state.padding + i * state.cell;
      const y = state.padding + i * state.cell;

      ctx.beginPath();
      ctx.moveTo(x, state.padding);
      ctx.lineTo(x, state.padding + (state.size-1)*state.cell);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(state.padding, y);
      ctx.lineTo(state.padding + (state.size-1)*state.cell, y);
      ctx.stroke();
    }

    if(state.showCoords){
      ctx.fillStyle = "rgba(0,0,0,.55)";
      ctx.font = "12px ui-sans-serif, system-ui";
      for(let i=0;i<state.size;i++){
        const x = state.padding + i * state.cell;
        const y = state.padding + i * state.cell;
        ctx.fillText(coordLabel(i+1), x-4, state.padding-10);
        ctx.fillText(String(i+1), state.padding-22, y+4);
      }
    }

    if(state.showStar){
      const pts = starPoints(state.size);
      ctx.fillStyle = "rgba(0,0,0,.65)";
      for(const [x,y] of pts){
        const px = state.padding + x * state.cell;
        const py = state.padding + y * state.cell;
        ctx.beginPath();
        ctx.arc(px, py, 3, 0, Math.PI*2);
        ctx.fill();
      }
    }
  }

  function starPoints(size){
    if(size === 15) return [[3,3],[11,3],[7,7],[3,11],[11,11]];
    if(size === 19) return [[3,3],[9,3],[15,3],[3,9],[9,9],[15,9],[3,15],[9,15],[15,15]];
    if(size === 13) return [[3,3],[9,3],[6,6],[3,9],[9,9]];
    const c = Math.floor(size/2);
    return [[c,c]];
  }

  function drawPiecesUpTo(step){
    for(let i=0;i<step;i++){
      const m = state.moves[i];
      drawPiece(m.x, m.y, m.p);
    }
  }

  function drawPiece(x, y, p){
    const cx = state.padding + x * state.cell;
    const cy = state.padding + y * state.cell;
    const r = Math.floor(state.cell * 0.43);

    const grad = ctx.createRadialGradient(cx - r*0.35, cy - r*0.35, r*0.2, cx, cy, r);
    if(p === 1){
      grad.addColorStop(0, "rgba(255,255,255,.18)");
      grad.addColorStop(1, "rgba(0,0,0,.95)");
    }else{
      grad.addColorStop(0, "rgba(255,255,255,.95)");
      grad.addColorStop(1, "rgba(220,220,220,.9)");
    }

    ctx.beginPath();
    ctx.fillStyle = grad;
    ctx.arc(cx, cy, r, 0, Math.PI*2);
    ctx.fill();

    ctx.strokeStyle = "rgba(0,0,0,.22)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawLastMarker(){
    if(state.stepIndex <= 0) return;
    const m = state.moves[state.stepIndex - 1];
    const cx = state.padding + m.x * state.cell;
    const cy = state.padding + m.y * state.cell;

    ctx.strokeStyle = "rgba(255,0,0,.75)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.floor(state.cell * 0.18), 0, Math.PI*2);
    ctx.stroke();
  }

  /** =========================
   * Turn / Placement
   * ========================= */
  function getCurrentPlayer(){
    const first = state.firstPlayer === "B" ? 1 : 2;
    if(state.stepIndex === 0) return first;
    const lastP = state.moves[state.stepIndex - 1].p;
    return nextPlayer(lastP);
  }

  function onCanvasClick(e){
    if(state.finished) return;

    // 人机对战下：不是人类回合则忽略点击
    if(state.aiEnabled && !isHumanTurn()) return;

    // 如果在回放历史步，剪掉未来步并继续
    if(state.stepIndex < state.moves.length){
      state.moves = state.moves.slice(0, state.stepIndex);
      rebuildGridFromMoves();
    }

    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const {x, y} = pickIntersection(mx, my);
    if(x < 0 || y < 0) return;
    if(state.grid[y][x] !== 0) return;

    placeMove(x, y, getCurrentPlayer(), true);
    maybeAIMove();
  }

  function placeMove(x, y, p, withSound){
    state.grid[y][x] = p;
    state.moves.push({x, y, p});
    state.stepIndex = state.moves.length;
    if(withSound) beep();

    const win = checkWin(x, y, p);
    if(win){
      state.finished = true;
      state.winner = p;
    }

    renderAll();
    renderMoves();
    syncInfo();
  }

  function pickIntersection(mx, my){
    const gx = (mx - state.padding) / state.cell;
    const gy = (my - state.padding) / state.cell;

    let x = Math.round(gx);
    let y = Math.round(gy);

    if(!state.snapAssist){
      const dx = Math.abs(gx - x);
      const dy = Math.abs(gy - y);
      if(dx > 0.25 || dy > 0.25) return {x:-1,y:-1};
    }

    if(x < 0 || y < 0 || x >= state.size || y >= state.size) return {x:-1,y:-1};
    return {x,y};
  }

  function rebuildGridFromMoves(){
    state.grid = makeGrid(state.size);
    for(const m of state.moves){
      state.grid[m.y][m.x] = m.p;
    }
    state.finished = false;
    state.winner = 0;

    for(const m of state.moves){
      if(checkWin(m.x, m.y, m.p)){
        state.finished = true;
        state.winner = m.p;
        break;
      }
    }
  }

  function undo(){
    if(state.moves.length === 0) return;

    // 人机对战：默认悔两步（自己一步 + AI 一步），体验更像常见棋类
    const stepsToUndo = state.aiEnabled ? 2 : 1;

    for(let k=0;k<stepsToUndo;k++){
      if(state.moves.length === 0) break;
      if(state.stepIndex < state.moves.length){
        state.stepIndex = Math.max(0, state.stepIndex - 1);
        jumpToStep(state.stepIndex);
        continue;
      }
      const m = state.moves.pop();
      state.grid[m.y][m.x] = 0;
      state.stepIndex = state.moves.length;
    }

    state.finished = false;
    state.winner = 0;
    renderAll();
    renderMoves();
    syncInfo();
  }

  function jumpToStep(step){
    state.stepIndex = Math.max(0, Math.min(step, state.moves.length));
    state.grid = makeGrid(state.size);
    for(let i=0;i<state.stepIndex;i++){
      const m = state.moves[i];
      state.grid[m.y][m.x] = m.p;
    }

    state.finished = false;
    state.winner = 0;
    if(state.stepIndex > 0){
      const m = state.moves[state.stepIndex - 1];
      if(checkWin(m.x, m.y, m.p)){
        state.finished = true;
        state.winner = m.p;
      }
    }

    renderAll();
    renderMoves();
    syncInfo();
  }

  /** =========================
   * Win check
   * ========================= */
  function checkWin(x, y, p){
    return (
      countLine(x, y, p, 1, 0) >= 5 ||
      countLine(x, y, p, 0, 1) >= 5 ||
      countLine(x, y, p, 1, 1) >= 5 ||
      countLine(x, y, p, 1, -1) >= 5
    );
  }

  function countLine(x, y, p, dx, dy){
    let count = 1;
    count += walk(x, y, p, dx, dy);
    count += walk(x, y, p, -dx, -dy);
    return count;
  }

  function walk(x, y, p, dx, dy){
    let c = 0;
    let nx = x + dx, ny = y + dy;
    while(nx >= 0 && ny >= 0 && nx < state.size && ny < state.size){
      if(state.grid[ny][nx] !== p) break;
      c++;
      nx += dx; ny += dy;
    }
    return c;
  }

  /** =========================
   * AI Core
   * ========================= */

  function maybeAIMove(){
    if(!state.aiEnabled) return;
    if(state.finished) return;

    // 如果处于回放状态，不自动下
    if(state.stepIndex < state.moves.length) return;

    const p = getCurrentPlayer();
    if(p !== aiPlayer()) return;

    // 让 UI 先渲染一下
    setTimeout(() => {
      if(state.finished) return;
      if(state.stepIndex < state.moves.length) return;

      const move = aiChooseMove(state.aiDepth);
      if(!move) return;

      placeMove(move.x, move.y, aiPlayer(), true);
    }, 60);
  }

  function aiChooseMove(depth){
    const me = aiPlayer();
    const opp = nextPlayer(me);

    // 1) 必胜
    const win = findImmediateWin(me);
    if(win) return win;

    // 2) 必防（对方下一步能赢就堵）
    const block = findImmediateWin(opp);
    if(block) return block;

    // 3) 搜索
    const candidates = generateCandidates(12); // 限制候选点数量，提升速度
    if(candidates.length === 0){
      // 空盘：下中心
      const c = Math.floor(state.size/2);
      if(state.grid[c][c] === 0) return {x:c,y:c};
      return null;
    }

    let best = null;
    let bestScore = -Infinity;

    // root: maximize
    for(const pos of candidates){
      doMove(pos.x, pos.y, me);
      const score = minimax(depth - 1, false, -Infinity, Infinity, me);
      undoMove(pos.x, pos.y);

      if(score > bestScore){
        bestScore = score;
        best = pos;
      }
    }
    return best;
  }

  function minimax(depth, isMax, alpha, beta, me){
    const opp = nextPlayer(me);

    // 终局/深度
    if(depth <= 0){
      return evaluateBoard(me);
    }

    // 如果最近一步已经形成胜负，evaluateBoard 会给极值，但这里也可以快速判断
    // 生成候选点（越深越少）
    const limit = depth >= 2 ? 10 : 14;
    const candidates = generateCandidates(limit);
    if(candidates.length === 0) return evaluateBoard(me);

    if(isMax){
      let best = -Infinity;
      for(const pos of candidates){
        doMove(pos.x, pos.y, me);
        // 若赢则直接给高分
        if(checkWin(pos.x, pos.y, me)){
          undoMove(pos.x, pos.y);
          return 1e9;
        }
        const val = minimax(depth - 1, false, alpha, beta, me);
        undoMove(pos.x, pos.y);
        best = Math.max(best, val);
        alpha = Math.max(alpha, best);
        if(beta <= alpha) break;
      }
      return best;
    }else{
      let best = Infinity;
      for(const pos of candidates){
        doMove(pos.x, pos.y, opp);
        if(checkWin(pos.x, pos.y, opp)){
          undoMove(pos.x, pos.y);
          return -1e9;
        }
        const val = minimax(depth - 1, true, alpha, beta, me);
        undoMove(pos.x, pos.y);
        best = Math.min(best, val);
        beta = Math.min(beta, best);
        if(beta <= alpha) break;
      }
      return best;
    }
  }

  function doMove(x,y,p){ state.grid[y][x] = p; }
  function undoMove(x,y){ state.grid[y][x] = 0; }

  function findImmediateWin(p){
    const candidates = generateCandidates(30);
    for(const pos of candidates){
      if(state.grid[pos.y][pos.x] !== 0) continue;
      doMove(pos.x, pos.y, p);
      const ok = checkWin(pos.x, pos.y, p);
      undoMove(pos.x, pos.y);
      if(ok) return pos;
    }
    return null;
  }

  function generateCandidates(maxN){
    // 只考虑已有棋子周围 2 格内的空点
    const size = state.size;
    const hasAny = state.moves.length > 0;

    const set = new Map();
    const add = (x,y) => {
      const k = x + "," + y;
      if(set.has(k)) return;
      set.set(k, {x,y});
    };

    if(!hasAny){
      const c = Math.floor(size/2);
      return [{x:c,y:c}];
    }

    for(const m of state.moves){
      for(let dy=-2; dy<=2; dy++){
        for(let dx=-2; dx<=2; dx++){
          const x = m.x + dx, y = m.y + dy;
          if(x<0||y<0||x>=size||y>=size) continue;
          if(state.grid[y][x] !== 0) continue;
          add(x,y);
        }
      }
    }

    // 对候选点做一个快速评分排序（越可能好越靠前）
    const arr = Array.from(set.values());
    arr.sort((a,b) => quickPointScore(b.x,b.y) - quickPointScore(a.x,a.y));

    return arr.slice(0, maxN);
  }

  function quickPointScore(x,y){
    const me = aiPlayer();
    const opp = nextPlayer(me);

    // 试着落一下，算局部形状分（快）
    let s = 0;

    doMove(x,y,me);
    s += localPointValue(x,y,me) * 1.2;
    undoMove(x,y);

    doMove(x,y,opp);
    s += localPointValue(x,y,opp) * 1.0; // 防守点也重要
    undoMove(x,y);

    return s;
  }

  function localPointValue(x,y,p){
    // 评估该点落子后，4个方向的连子长度与“活口”情况
    const dirs = [[1,0],[0,1],[1,1],[1,-1]];
    let total = 0;
    for(const [dx,dy] of dirs){
      const info = lineInfo(x,y,p,dx,dy);
      total += shapeScore(info.len, info.open);
    }
    return total;
  }

  function lineInfo(x,y,p,dx,dy){
    // 从(x,y)向两侧统计连续同色与两端是否为空
    let len = 1;
    let open = 0;

    // forward
    let fx = x+dx, fy = y+dy;
    while(inBoard(fx,fy) && state.grid[fy][fx] === p){
      len++; fx+=dx; fy+=dy;
    }
    if(inBoard(fx,fy) && state.grid[fy][fx] === 0) open++;

    // backward
    let bx = x-dx, by = y-dy;
    while(inBoard(bx,by) && state.grid[by][bx] === p){
      len++; bx-=dx; by-=dy;
    }
    if(inBoard(bx,by) && state.grid[by][bx] === 0) open++;

    return {len, open};
  }

  function shapeScore(len, open){
    // len: 连子数（含该点），open: 两端空口数量(0/1/2)
    // 这是一个常见启发式：活四 > 冲四 > 活三 > ...
    if(len >= 5) return 10000000;

    if(len === 4 && open === 2) return 200000; // 活四
    if(len === 4 && open === 1) return 50000;  // 冲四

    if(len === 3 && open === 2) return 20000;  // 活三
    if(len === 3 && open === 1) return 4000;   // 眠三

    if(len === 2 && open === 2) return 1500;   // 活二
    if(len === 2 && open === 1) return 400;    // 眠二

    if(len === 1 && open === 2) return 80;

    return 10;
  }

  function evaluateBoard(me){
    const opp = nextPlayer(me);

    // 先检查是否已经五连（极值）
    // 这里用最后一手检查不可靠（搜索层中没有 moves），所以做全盘扫描的近似判定
    // 为了性能：只对已有棋子附近做分数
    let scoreMe = 0;
    let scoreOpp = 0;

    const candidates = generateCandidates(40);
    // 候选周围的落点能代表局势强弱
    for(const pos of candidates){
      // 试落我方
      doMove(pos.x,pos.y,me);
      scoreMe += localPointValue(pos.x,pos.y,me);
      if(checkWin(pos.x,pos.y,me)) { undoMove(pos.x,pos.y); return 1e9; }
      undoMove(pos.x,pos.y);

      // 试落对方
      doMove(pos.x,pos.y,opp);
      scoreOpp += localPointValue(pos.x,pos.y,opp);
      if(checkWin(pos.x,pos.y,opp)) { undoMove(pos.x,pos.y); return -1e9; }
      undoMove(pos.x,pos.y);
    }

    return scoreMe - scoreOpp * 1.05;
  }

  function inBoard(x,y){
    return x>=0 && y>=0 && x<state.size && y<state.size;
  }

  /** =========================
   * Moves list & raw json
   * ========================= */
  function renderMoves(){
    movesList.innerHTML = "";
    for(let i=0;i<state.moves.length;i++){
      const m = state.moves[i];
      const li = document.createElement("li");
      const stepNo = i + 1;
      const side = playerName(m.p);
      const pos = xyToHuman(m.x, m.y);
      li.textContent = `#${stepNo} ${side} · ${pos} (${m.x+1},${m.y+1})`;
      if(i === state.stepIndex - 1) li.classList.add("active");
      li.addEventListener("click", () => jumpToStep(stepNo));
      movesList.appendChild(li);
    }
    rawJson.value = JSON.stringify(exportPayload(), null, 2);
  }

  function exportPayload(){
    return {
      version: 2,
      meta: {
        size: state.size,
        cell: state.cell,
        boardColor: state.boardColor,
        lineColor: state.lineColor,
        firstPlayer: state.firstPlayer,
        aiEnabled: state.aiEnabled,
        humanSide: state.humanSide,
        aiDepth: state.aiDepth,
        createdAt: new Date().toISOString()
      },
      moves: state.moves
    };
  }

  function importPayload(obj){
    if(!obj || !Array.isArray(obj.moves)) throw new Error("JSON 格式不对：缺少 moves 数组");

    const meta = obj.meta || {};
    const size = Number(meta.size || 15);
    if(![13,15,19].includes(size)) throw new Error("棋盘大小仅支持 13/15/19");

    state.size = size;
    state.cell = Number(meta.cell || state.cell);
    state.boardColor = meta.boardColor || state.boardColor;
    state.lineColor = meta.lineColor || state.lineColor;
    state.firstPlayer = meta.firstPlayer === "W" ? "W" : "B";

    // AI meta
    state.aiEnabled = meta.aiEnabled ?? state.aiEnabled;
    state.humanSide = meta.humanSide === "W" ? "W" : "B";
    state.aiDepth = Number(meta.aiDepth || state.aiDepth);

    // update controls
    elBoardSize.value = String(state.size);
    elCellSize.value = String(state.cell);
    elCellSizeVal.textContent = String(state.cell);
    elBoardColor.value = state.boardColor;
    elLineColor.value = state.lineColor;
    elFirstPlayer.value = state.firstPlayer;

    if(elAiEnabled){
      elAiEnabled.checked = !!state.aiEnabled;
      elHumanSide.value = state.humanSide;
      elAiDepth.value = String(state.aiDepth);
    }

    // rebuild
    state.grid = makeGrid(state.size);
    state.moves = [];
    state.stepIndex = 0;
    state.finished = false;
    state.winner = 0;

    for(const m of obj.moves){
      const x = Number(m.x), y = Number(m.y);
      const p = Number(m.p);
      if(!Number.isInteger(x) || !Number.isInteger(y) || ![1,2].includes(p)) continue;
      if(x<0||y<0||x>=state.size||y>=state.size) continue;
      if(state.grid[y][x] !== 0) continue;
      state.grid[y][x] = p;
      state.moves.push({x,y,p});
    }
    state.stepIndex = state.moves.length;

    if(state.stepIndex > 0){
      const last = state.moves[state.stepIndex - 1];
      if(checkWin(last.x, last.y, last.p)){
        state.finished = true;
        state.winner = last.p;
      }
    }

    applyCanvasSize();
    renderAll();
    renderMoves();
    syncInfo();

    // 导入后如果轮到 AI，可继续下
    maybeAIMove();
  }

  /** =========================
   * Info sync
   * ========================= */
  function syncInfo(){
    const p = getCurrentPlayer();
    const who = (state.aiEnabled && p === aiPlayer()) ? `${playerName(p)}（AI）` : playerName(p);

    elTurnText.textContent = who;
    elStatusText.textContent = state.finished ? "已结束" : "进行中";
    elMoveCountText.textContent = String(state.stepIndex);

    if(state.stepIndex > 0){
      const m = state.moves[state.stepIndex - 1];
      elLastMoveText.textContent = `最后一步：${playerName(m.p)} ${xyToHuman(m.x, m.y)}`;
    }else{
      elLastMoveText.textContent = "暂无落子";
    }

    if(state.finished){
      elWinnerText.textContent = `胜者：${playerName(state.winner)}${(state.aiEnabled && state.winner === aiPlayer()) ? "（AI）" : ""}`;
    }else{
      elWinnerText.textContent = "胜负未定";
    }
  }

  /** =========================
   * Controls
   * ========================= */
  function bindControls(){
    canvas.addEventListener("click", onCanvasClick);

    btnUndo.addEventListener("click", () => {
      if(state.finished){
        state.finished = false; state.winner = 0;
      }
      undo();
      renderAll();
      renderMoves();
      syncInfo();

      // 悔棋后如果轮到 AI，自动下
      maybeAIMove();
    });

    btnRestart.addEventListener("click", () => resetGame());

    btnExport.addEventListener("click", async () => {
      const data = JSON.stringify(exportPayload(), null, 2);
      try{
        await navigator.clipboard.writeText(data);
        alert("棋谱已复制到剪贴板（JSON）。");
      }catch(_){
        const blob = new Blob([data], {type:"application/json"});
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "gomoku_record.json";
        a.click();
        URL.revokeObjectURL(a.href);
      }
    });

    fileImport.addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if(!f) return;
      const text = await f.text();
      try{
        importPayload(JSON.parse(text));
      }catch(err){
        alert("导入失败：" + err.message);
      }finally{
        fileImport.value = "";
      }
    });

    // settings
    elBoardSize.addEventListener("change", () => {
      state.size = Number(elBoardSize.value);
      resetGame();
    });

    elCellSize.addEventListener("input", () => {
      state.cell = Number(elCellSize.value);
      elCellSizeVal.textContent = String(state.cell);
      applyCanvasSize();
      renderAll();
      renderMoves();
      syncInfo();
    });

    elBoardColor.addEventListener("input", () => {
      state.boardColor = elBoardColor.value;
      renderAll();
    });

    elLineColor.addEventListener("input", () => {
      state.lineColor = elLineColor.value;
      renderAll();
    });

    elShowCoords.addEventListener("change", () => {
      state.showCoords = elShowCoords.checked;
      renderAll();
    });

    elShowStar.addEventListener("change", () => {
      state.showStar = elShowStar.checked;
      renderAll();
    });

    elSoundOn.addEventListener("change", () => {
      state.soundOn = elSoundOn.checked;
    });

    elFirstPlayer.addEventListener("change", () => {
      state.firstPlayer = elFirstPlayer.value === "W" ? "W" : "B";
      // 如果用户手动改先手，同时同步 humanSide（保证逻辑统一）
      // 默认认为“先手=黑”，如果改成白先，那么人类默认执白（可在下方 AI 设置再改）
      resetGame();
    });

    elSnapAssist.addEventListener("change", () => {
      state.snapAssist = elSnapAssist.checked;
    });

    // AI controls（新增）
    if(elAiEnabled){
      elAiEnabled.addEventListener("change", () => {
        state.aiEnabled = elAiEnabled.checked;
        syncInfo();
        maybeAIMove();
      });

      elHumanSide.addEventListener("change", () => {
        state.humanSide = elHumanSide.value === "W" ? "W" : "B";
        // 同步 firstPlayer：黑先更符合常规。若人类执白，AI 执黑先手
        state.firstPlayer = (state.humanSide === "B") ? "B" : "B"; // 黑永远先手（常规）
        elFirstPlayer.value = "B";
        resetGame();
      });

      elAiDepth.addEventListener("change", () => {
        state.aiDepth = Number(elAiDepth.value);
      });
    }

    // tabs
    const tabs = document.querySelectorAll(".tab");
    tabs.forEach(t => t.addEventListener("click", () => {
      tabs.forEach(x => x.classList.remove("active"));
      t.classList.add("active");
      const name = t.dataset.tab;
      $("tab-moves").classList.toggle("hidden", name !== "moves");
      $("tab-raw").classList.toggle("hidden", name !== "raw");
    }));

    btnApplyRaw.addEventListener("click", () => {
      try{
        importPayload(JSON.parse(rawJson.value));
      }catch(err){
        alert("应用失败：" + err.message);
      }
    });
  }

  /** =========================
   * Boot
   * ========================= */
  function boot(){
    state.size = Number(elBoardSize.value);
    state.cell = Number(elCellSize.value);
    state.boardColor = elBoardColor.value;
    state.lineColor = elLineColor.value;
    state.showCoords = elShowCoords.checked;
    state.showStar = elShowStar.checked;
    state.soundOn = elSoundOn.checked;
    state.firstPlayer = elFirstPlayer.value === "W" ? "W" : "B";
    state.snapAssist = elSnapAssist.checked;

    if(elAiEnabled){
      state.aiEnabled = elAiEnabled.checked;
      state.humanSide = elHumanSide.value === "W" ? "W" : "B";
      state.aiDepth = Number(elAiDepth.value);
      // 常规：黑先
      state.firstPlayer = "B";
      elFirstPlayer.value = "B";
    }

    bindControls();
    resetGame();
  }

  boot();
})();
