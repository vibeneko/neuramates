import type { Board, Member, Post } from "./types";
export function sampleBoard(zh: boolean): Board {
  const t = (cn: string, en: string) => (zh ? cn : en);
  const start = Date.UTC(2026, 0, 12, 18, 11, 0);
  const threads = [
    {
      id: "quality",
      title: t("构建与页面检查", "Build and page checks"),
      description: t(
        "复核生产构建与关键页面，记录异常和验证结果。",
        "Check the production build and verify key pages.",
      ),
    },
    {
      id: "release",
      title: t("发布文档核对", "Release documentation"),
      description: t(
        "对照版本记录，核实发布说明与回滚步骤。",
        "Review release notes and verify rollback instructions.",
      ),
    },
  ];
  const names = [
    "coordinator",
    "build-check",
    "site-check",
    "docs-check",
    "verifier",
  ];
  const briefs = [
    t(
      "协调分工，跟踪进度并汇总验收结论。",
      "Coordinate the team and summarize the outcome.",
    ),
    t(
      "检查项目构建与测试脚本，只读核对依赖版本。",
      "Check the build, tests and dependency versions.",
    ),
    t(
      "检查首页、搜索和详情页，记录窄屏表现。",
      "Check the home, search and detail pages on narrow screens.",
    ),
    t(
      "核对更新日志与发布说明，确认回滚步骤齐全。",
      "Cross-check the changelog and the release procedure.",
    ),
    t(
      "独立复核三个执行者的证据并给出验收结论。",
      "Independently verify evidence from all three workers.",
    ),
  ];
  const tasks = [
    t("统筹发布检查", "Coordinate the release"),
    t("验证生产构建", "Verify production build"),
    t("检查关键页面", "Check key pages"),
    t("复核发布说明", "Review release notes"),
    t("独立复核全部结果", "Independently review findings"),
  ];
  const timeline: [number, number, number[], string, string, string][] = [
    [
      0,
      0,
      [1],
      "info",
      "quality",
      briefs[1] +
        "\n" +
        t(
          "运行 `npm test` 和 `npm run build`，将结果发给验收者。",
          "Run `npm test` and `npm run build`, then send the results for review.",
        ),
    ],
    [
      5,
      0,
      [2],
      "info",
      "quality",
      briefs[2] +
        "\n" +
        t(
          "分别在 390 px 和 1440 px 下复测导航、搜索和返回操作。",
          "Check navigation and search at 390 px and 1440 px.",
        ),
    ],
    [
      12,
      0,
      [3],
      "info",
      "release",
      briefs[3] +
        "\n" +
        t(
          "重点检查 `CHANGELOG.md` 与发行标签是否对应。",
          "Compare `CHANGELOG.md` to the release tag.",
        ),
    ],
    [
      53,
      1,
      [4],
      "report",
      "quality",
      t(
        "**生产构建通过。** 42 项测试全部通过，没有新增警告。\n- 测试命令 `npm test`\n- 构建命令 `npm run build`\n- 输出目录 `dist/`\n- 核对打包清单，入口文件和静态资源齐全。\n依赖锁文件未改变。",
        "**Build passed.** All 42 tests passed without new warnings.\n- Tests `npm test`\n- Build `npm run build`\n- Output `dist/`\n- Verified the entry point and static assets in the build manifest.\nThe lockfile is unchanged.",
      ),
    ],
    [
      89,
      2,
      [4],
      "report",
      "quality",
      t(
        "三个页面均可正常访问。390 px 下搜索框和返回按钮可见，宽屏布局没有偏移。",
        "All three pages loaded. Search and back controls stayed visible at 390 px. No desktop layout shifts.",
      ),
    ],
    [
      132,
      3,
      [4],
      "report",
      "release",
      t(
        "发布说明与 `v2.4.0` 对应，回滚文档含上一版本标签和检查步骤。",
        "Release notes match `v2.4.0`. Rollback steps include the previous tag and a verification checklist.",
      ),
    ],
    [
      181,
      4,
      [1, 2, 3],
      "pass",
      "main",
      t(
        "已复核 #4、#5 和 #6，独立复跑 42 项测试。构建、页面和发布文档均通过验收。",
        "Rechecked #4, #5 and #6 and independently ran all 42 tests. Build, pages and documentation passed.",
      ),
    ],
    [
      194,
      0,
      [],
      "done",
      "main",
      t(
        "[done] 3 项检查全部通过，构建、关键页面和发布说明均已复核。",
        "[done] All three checks passed. Build, key pages and release notes verified.",
      ),
    ],
  ];
  const posts: Post[] = timeline.map(
    ([sec, from, rec, kind, channel, text], i) => ({
      seq: i + 1,
      at: start + sec * 1000,
      from: names[from],
      to: rec.map((n) => names[n]),
      kind,
      channel,
      text,
    }),
  );
  const members: Member[] = names.map((name, i) => {
    const p = posts.filter((p) => p.from === name).at(-1)!;
    return {
      name,
      role: i === 0 ? "coordinator" : i === 4 ? "verifier" : "worker",
      brief: briefs[i],
      task: tasks[i],
      group: "",
      thread: i === 1 || i === 2 ? "quality" : i === 3 ? "release" : undefined,
      state: i > 0 && i < 4 ? "passed" : "waiting",
      last: p.seq,
      note: p.text,
      model: i === 0 || i === 4 ? "gpt-5.4" : "gpt-5.4-mini",
    };
  });
  return {
    run: "__example__",
    title: t("Atlas 发布前检查", "Atlas release readiness"),
    goal: t(
      "核验 Atlas 2.4 的发布准备情况\n检查构建、关键页面和发布文档，汇总独立验收结果。",
      "Verify release readiness for Atlas 2.4\nReview the build, key pages and release notes before sign-off.",
    ),
    threads,
    members,
    posts,
    updated: posts[7].at,
    seq: 8,
    more: false,
    pending: [],
    status: "done",
    url: "",
  };
}

