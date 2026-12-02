/*
 * 二元记忆算法，作用于一个“学习项”：{ease, interval(天), reps, due, last, new}
 * 认识（右滑）：连续认识次数 +1，间隔 1 → 3 → 7 天，之后按 ease 倍数增长
 * 不认识（左滑）：连续次数清零，间隔归零，约 1 分钟后（本轮靠前）再出现，ease 降低
 * streak 是另一个计数：连续答“熟悉”的次数（任何时候都算），答错清零，用来判断熟练度。
 * 复习不受到期限制，想练多少练多少；为避免提前反复复习把间隔越撑越大：
 * 对已经毕业（interval>0）的项，没到期就认识，只算练习——不改间隔、不加次数。
 */
const SRS = {
  DAY: 864e5,
  grade(c, known, now = Date.now()) {
    const early = c.interval > 0 && now < c.due;
    c.last = now;
    c.streak = known ? (c.streak || 0) + 1 : 0; // 连续“熟悉”次数：不看是否到期，练习也算；用于判断熟练度
    if (!known) {
      c.reps = 0; c.interval = 0; c.ease = Math.max(1.3, c.ease - 0.2);
      c.due = now + 60000; c.new = false;
      return;
    }
    if (early) return; // 练习，不改排期
    const prev = c.interval;
    c.reps++; c.new = false;
    c.interval = c.reps === 1 ? 1 : c.reps === 2 ? 3 : c.reps === 3 ? 7 : Math.max(prev + 1, Math.round(prev * c.ease));
    c.ease = Math.min(2.5, c.ease + 0.05);
    c.due = now + c.interval * SRS.DAY;
  },
};
