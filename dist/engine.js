/*
 * Browser port of play.try_play / play.try_win from aohajin/doudizhu_resolver
 * (49638be), with rank-only move generation based on its bundled onestraw
 * engine. See licenses/doudizhu-resolver.txt and licenses/doudizhu.txt.
 * Full-information, two-player play. No heuristic cutoff affects the result.
 */
(function installDDZ() {
  "use strict";

  const ranks = Object.freeze([
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
    "10",
    "J",
    "Q",
    "K",
    "A",
    "2",
    "小王",
    "大王",
  ]);
  const joker = 13;
  const deuce = 12;
  const shapeCache = new Map();
  const handCache = new Map();

  function countCards(cards) {
    const counts = Array(ranks.length).fill(0);
    for (const rank of cards) {
      if (!Number.isInteger(rank) || rank < 0 || rank >= ranks.length)
        throw new Error("无法识别这张牌");
      counts[rank]++;
      if (counts[rank] > (rank < joker ? 4 : 1))
        throw new Error("手牌超过一副牌的张数");
    }
    return counts;
  }

  function shapeOf(types) {
    const key = Array.from(types)
      .sort()
      .map(([type, weight]) => type + ":" + weight)
      .join(";");
    if (!shapeCache.has(key))
      shapeCache.set(key, {
        key,
        types: Array.from(types),
        bomb: types.has("bomb"),
        rocket: types.has("rocket"),
      });
    return shapeCache.get(key);
  }

  function beats(move, target) {
    if (!target) return true;
    if (target.rocket) return false;
    if (move.rocket || (move.bomb && !target.bomb)) return true;
    for (const [type, weight] of move.types) {
      for (const [other, limit] of target.types) {
        if (type === other && weight > limit) return true;
      }
    }
    return false;
  }

  // A mixed-radix integer names each possible subhand without a collision.
  // Removing a contained move is subtraction. Its rank comparisons are shared
  // by every descendant position with the same remaining hand.
  function compileHand(counts) {
    const cacheKey = counts.join("");
    if (handCache.has(cacheKey)) return handCache.get(cacheKey);
    const stride = [];
    let capacity = 1;
    for (const count of counts) {
      stride.push(capacity);
      capacity *= count + 1;
    }
    const full = capacity - 1;
    const used = Array(ranks.length).fill(0);
    const indexed = new Map();

    function record(type, weight) {
      let code = 0;
      for (let rank = 0; rank < ranks.length; rank++)
        code += used[rank] * stride[rank];
      let move = indexed.get(code);
      if (!move) {
        const cards = [];
        const groups = [];
        for (let rank = 0; rank < ranks.length; rank++) {
          if (used[rank]) groups.push([rank, used[rank]]);
          for (let n = 0; n < used[rank]; n++) cards.push(rank);
        }
        move = { code, cards, groups, types: new Map() };
        indexed.set(code, move);
      }
      // Two quads, for example, can both be the main four. The upstream
      // comparison retains the highest weight of each matching shape.
      move.types.set(type, Math.max(weight, move.types.get(type) ?? -1));
    }

    function wings(start, remaining, each, type, weight) {
      if (!remaining) {
        record(type, weight);
        return;
      }
      for (let rank = start; rank < ranks.length; rank++) {
        // The main ranks are never wings. Multiple wings can share a rank.
        if (used[rank]) continue;
        const max = Math.min(remaining, Math.floor(counts[rank] / each));
        for (let amount = 1; amount <= max; amount++) {
          used[rank] = amount * each;
          wings(rank + 1, remaining - amount, each, type, weight);
        }
        used[rank] = 0;
      }
    }

    for (let rank = 0; rank < ranks.length; rank++) {
      for (let n = 1; n <= counts[rank]; n++) {
        used[rank] = n;
        record(["", "solo", "pair", "trio", "bomb"][n], rank);
        if (n === 3 || n === 4) {
          const family = n === 3 ? "trio" : "four";
          const wingCount = n === 3 ? 1 : 2;
          wings(0, wingCount, 1, family + "Singles", rank);
          wings(0, wingCount, 2, family + "Pairs", rank);
        }
      }
      used[rank] = 0;
    }
    if (counts[13] && counts[14]) {
      used[13] = used[14] = 1;
      record("rocket", 0);
      used[13] = used[14] = 0;
    }

    const chainLimits = [
      [1, 5, 12],
      [2, 3, 10],
      [3, 2, 6],
    ];
    for (const [each, min, max] of chainLimits) {
      for (let low = 0; low <= deuce - min; low++) {
        let high = low;
        while (high < deuce && high < low + max && counts[high] >= each) {
          used[high] = each;
          const length = ++high - low;
          if (length < min) continue;
          const family = "chain" + each + "x" + length;
          record(family, low);
          if (each === 3) {
            if (length <= 5) wings(0, length, 1, family + "Singles", low);
            if (length <= 4) wings(0, length, 2, family + "Pairs", low);
          }
        }
        used.fill(0, low, high);
      }
    }

    // Long combinations first: either search can take an immediate exit when
    // the hand empties, or it reaches smaller, cheaper subgames sooner.
    const moves = Array.from(indexed.values()).sort(
      (a, b) =>
        b.cards.length - a.cards.length ||
        a.cards.at(-1) - b.cards.at(-1) ||
        a.code - b.code,
    );
    for (const move of moves) {
      move.shape = shapeOf(move.types);
      delete move.types;
    }
    const result = { full, capacity, stride, counts, moves, indexed };
    if (handCache.size >= 16) handCache.delete(handCache.keys().next().value);
    handCache.set(cacheKey, result);
    return result;
  }

  function targetOf(previous) {
    if (!previous?.length) return null;
    const hand = compileHand(countCards(previous));
    const move = hand.indexed.get(hand.full);
    if (!move) throw new Error("上一手牌型无效");
    return move.shape;
  }

  function legalMoves(hand, previous = null) {
    const target = targetOf(previous);
    const result = compileHand(countCards(hand))
      .moves.filter((move) => beats(move.shape, target))
      .map((move) => move.cards.slice());
    if (target) result.push([]);
    return result;
  }

  function isLegal(hand, move, previous = null) {
    if (!Array.isArray(move)) return false;
    if (!move.length) return Boolean(previous?.length);
    const table = compileHand(countCards(hand));
    const played = countCards(move);
    let code = 0;
    for (let rank = 0; rank < played.length; rank++) {
      if (played[rank] > table.counts[rank]) return false;
      code += played[rank] * table.stride[rank];
    }
    const entry = table.indexed.get(code);
    return Boolean(entry && beats(entry.shape, targetOf(previous)));
  }

  function solve(hand, opponent, previous = null, all = false) {
    const counts = [countCards(hand), countCards(opponent)];
    for (let rank = 0; rank < ranks.length; rank++) {
      if (counts[0][rank] + counts[1][rank] > (rank < joker ? 4 : 1))
        throw new Error("两副手牌中有重复的牌");
    }
    const tables = counts.map(compileHand);
    const cachedMoves = [new Map(), new Map()];
    const target = targetOf(previous);
    // A fixed-size transposition table keeps long searches within browser
    // memory limits. Verify the entire position and reply class on a hit;
    // a hash collision only evicts a result, never changes the answer.
    const maxStates = tables[0].capacity * tables[1].capacity;
    const slots =
      2 ** Math.min(20, Math.max(6, Math.ceil(Math.log2(maxStates)) + 2));
    const stateKeys = new Float64Array(slots);
    const stateValues = new Uint32Array(slots);

    // Compile responses against a whole starting hand, then filter that short
    // list when cards leave the table. Targets with identical reply lists get
    // the same identity in the transposition table.
    const responses = tables.map((table) => {
      const byShape = new Map();
      const byList = new Map();
      function to(last) {
        if (byShape.has(last)) return byShape.get(last);
        const choices = table.moves.filter((move) => beats(move.shape, last));
        const signature =
          (last ? "follow/" : "lead/") +
          choices.map((move) => move.code).join(",");
        let reply = byList.get(signature);
        if (!reply) {
          reply = { choices, id: byList.size };
          byList.set(signature, reply);
        }
        byShape.set(last, reply);
        return reply;
      }
      return to;
    });

    function options(side, code, last) {
      const cache = cachedMoves[side];
      let hand = cache.get(code);
      const table = tables[side];
      if (!hand) {
        const counts = table.stride.map(
          (stride, rank) =>
            Math.floor(code / stride) % (table.counts[rank] + 1),
        );
        hand = { counts, replies: new Map() };
        if (cache.size >= 16384) cache.clear();
        cache.set(code, hand);
      }
      const target = responses[side](last);
      if (!hand.replies.has(target)) {
        hand.replies.set(
          target,
          target.choices.filter((move) =>
            move.groups.every(([rank, n]) => hand.counts[rank] >= n),
          ),
        );
      }
      return hand.replies.get(target);
    }

    function canWin(side, mine, theirs, last) {
      if (!mine) return true;
      if (!theirs) return false;
      const table = tables[side];
      const finish = table.indexed.get(mine);
      if (finish && beats(finish.shape, last)) return true;

      const otherSide = 1 - side;
      const key = mine * tables[otherSide].capacity + theirs;
      const replyType = responses[side](last);
      const tag = 1 + side + 2 * replyType.id;
      const hash =
        (key ^ Math.floor(key / 4294967296)) + Math.imul(tag, 0x9e3779b1);
      const mixed = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
      const slot = (mixed ^ (mixed >>> 13)) & (slots - 1);
      const packed = stateValues[slot];
      if (packed >>> 1 === tag && stateKeys[slot] === key)
        return Boolean(packed & 1);
      const moves = options(side, mine, last);
      const otherFinish = tables[otherSide].indexed.get(theirs);
      let win = false;
      const contestable = [];
      for (const move of moves) {
        if (otherFinish && beats(otherFinish.shape, move.shape)) continue;
        const remainder = mine - move.code;
        const replies = options(otherSide, theirs, move.shape);
        if (!replies.length) {
          // No possible reply: the only edge is a pass, returning the lead.
          win = canWin(side, remainder, theirs, null);
        } else {
          const exit = table.indexed.get(remainder);
          if (exit && replies.every((reply) => beats(exit.shape, reply.shape)))
            win = true;
          else contestable.push(move);
        }
        if (win) break;
      }
      // Passing and all contestable plays use the negated opponent result,
      // exactly as in upstream try_play(). Search ends only at a proven win
      // or when all available moves lose.
      if (!win && last && !otherFinish)
        win = !canWin(otherSide, theirs, mine, null);
      if (!win) {
        for (const move of contestable) {
          if (!canWin(otherSide, theirs, mine - move.code, move.shape)) {
            win = true;
            break;
          }
        }
      }
      stateKeys[slot] = key;
      stateValues[slot] = (tag << 1) | Number(win);
      return win;
    }

    const own = tables[0];
    const other = tables[1];
    if (!own.full || !other.full)
      return { win: !own.full, best: [], winningMoves: [] };
    const candidates = own.moves.filter((move) => beats(move.shape, target));
    const winningMoves = [];
    for (const move of candidates) {
      if (!canWin(1, other.full, own.full - move.code, move.shape)) {
        winningMoves.push(move.cards.slice());
        if (!all) break;
      }
    }
    if (
      target &&
      (all || !winningMoves.length) &&
      !canWin(1, other.full, own.full, null)
    )
      winningMoves.push([]);
    return {
      win: winningMoves.length > 0,
      best: winningMoves[0] ?? candidates[0]?.cards.slice() ?? [],
      winningMoves,
    };
  }

  globalThis.DDZ = Object.freeze({
    ranks,
    legalMoves,
    isLegal,
    solve,
    install: installDDZ,
  });
})();
