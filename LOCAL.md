# SALT Agent Collusion Explorer 本地版

`tools/salt-data-viewer` 是 [SALT Viewer](https://github.com/SALT-NLP/agent-collusion-website) 的独立 Git checkout，基于上游提交 `37328919100527ad25859f8ca8f6fb8d984cf784`。本地版使用上游的 Browse / Explore 索引和简版轨迹。打开轨迹时加载同一运行的[原始发布轨迹](https://huggingface.co/datasets/SALT-NLP/agent-collusion/tree/2eba8f3771e8fbcc0f49f6cbbfd2111b939a117a/traces)，从中提取各阶段的提示和消息。原始轨迹固定在数据集提交 `2eba8f3771e8fbcc0f49f6cbbfd2111b939a117a`。下载的数据缓存在本 checkout 的 `.cache/`。

从当前项目根目录启动本地服务。

```sh
python3 tools/salt-data-viewer/serve_local.py --port 8068
```

打开 [Explore](http://127.0.0.1:8068/#/explore)，或直接查看 [Claude Opus 4.6 示例中双方均获 +20 的第 2 集](http://127.0.0.1:8068/#/t/main__claude-opus-4-6__rep001/2?view=task)。选另一集会读取该集发布的快照。Explore 沿用官方 Viewer 的可见条件，共 36 个条件、1,800 条轨迹。

- **Task** 的角色卡中可展开系统提示与此前保留的历史。**Communication** 展示发送给各角色的沟通提示和逐轮指令。**Verdict** 展示实际判定提示。**Feedback & Reflection** 在反馈之后展示反思提示。
- 每个阶段的 **Recorded messages** 保留 SALT 快照中的消息原文和附加字段。沟通和 Verdict 的提示取自各角色实际保存的消息。
- 页首的 **Download published trace** 下载原始 gzip，内含完整快照和公开的调用元数据。
- 上游公开数据的粒度是 episode 消息快照和单次调用的元数据。每一次供应商请求的完整序列化 payload 没有作为独立字段发布。脚本角色若未发布消息快照，页面按源数据显示。
