class CopilotChat {
  constructor(baseUrl, conversationId = null) {
    this.RS = "\x1e";
    this.baseUrl = baseUrl;
    this.conversationId = conversationId || crypto.randomUUID();
    this.isStartOfSession = !conversationId;
    this.turnCount = 1;
    this.invocationId = 0;
    this.ws = null;
    this.ready = false;
    this.conversationSignature = null;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const reqId = crypto.randomUUID().replaceAll("-", "");
      const url = new URL(this.baseUrl);
      url.searchParams.set("ConversationId", this.conversationId);
      url.searchParams.set("chatsessionid", reqId);
      url.searchParams.set("clientrequestid", reqId);

      this.ws = new WebSocket(url.toString());

      this.ws.onopen = () => {
        this.ws.send(JSON.stringify({ protocol: "json", version: 1 }) + this.RS);
      };

      this.ws.onmessage = (event) => {
        for (const raw of event.data.split(this.RS).filter(Boolean)) {
          const msg = JSON.parse(raw);

          if (Object.keys(msg).length === 0) {
            this.ready = true;
            console.log(`✅ 接続完了 (convId: ${this.conversationId}, turn: ${this.turnCount})`);
            resolve();
            continue;
          }

          if (msg.type === 1) {
            const m = msg.arguments?.[0]?.messages?.[0];
            if (m?.text) this._lastText = m.text;
          }

          if (msg.type === 2) {
            const result = msg.item?.result;
            // 次のターンに引き継ぐためのトークンを保存
            if (msg.item?.conversationTransferToken) {
              this.conversationSignature = msg.item.conversationTransferToken;
            }

            const botMsgs = (msg.item?.messages || []).filter((m) => m.author === "bot" && m.text);
            const lastBot = botMsgs[botMsgs.length - 1];

            if (result?.value && result.value !== "Success") {
              console.warn(`⚠️ 状態: ${result.value} / ${result.message || ""}`, msg.item);
            } else {
              console.log("🤖 応答:\n" + (lastBot?.text || this._lastText || "(本文なし)"));
              this.turnCount++;
            }
            this._lastText = "";
            if (this._resolveTurn) {
              this._resolveTurn(msg);
              this._resolveTurn = null;
            }
          }
        }
      };

      this.ws.onerror = (err) => {
        console.error("❌ WSエラー:", err);
        reject(err);
      };
      this.ws.onclose = (e) => {
        this.ready = false;
      };
    });
  }

  async send(text) {
    // 毎ターン新しい接続（新しい clientrequestid / chatsessionid）にする
    if (this.ws) {
      this.ws.close();
      this.ready = false;
    }
    await this.connect();

    return new Promise((resolve) => {
      this._resolveTurn = resolve;
      const traceId = crypto.randomUUID().replaceAll("-", "");
      const arg = {
        source: "officeweb",
        optionsSets: [],
        allowedMessageTypes: ["Chat"],
        sliceIds: [],
        isStartOfSession: this.isStartOfSession,
        message: {
          author: "user",
          text,
          messageType: "Chat",
          locale: "ja-jp",
          market: "ja-jp",
          turnCount: this.turnCount,
        },
        conversationId: this.conversationId,
        traceId,
        requestId: traceId,
      };

      if (this.conversationSignature) {
        arg.conversationSignature = this.conversationSignature;
      }

      const payload = {
        arguments: [arg],
        invocationId: String(this.invocationId++),
        target: "chat",
        type: 4,
      };

      this.isStartOfSession = false;
      console.log(`👤 送信 (turn ${this.turnCount}): ${text}`);
      this.ws.send(JSON.stringify(payload) + this.RS);
    });
  }

  close() {
    this.ws?.close();
  }
}


const baseUrl = "xxxx"
const chat = new CopilotChat(baseUrl);
await chat.send("こんにちは！日本の首都は？");
await chat.send("そこの人口はだいたいどれくらい？");
