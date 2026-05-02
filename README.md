# typescript-ink-use-input-capabilities-demo

## 简介

这个 Demo 用来直接观察 Ink 里 `useInput` 到底能拿到什么。

它同时开了 3 层观察：

- `useInput`：高层按键语义
- `usePaste`：专门观察 paste
- `stdin.on("data")`：底层原始字节

所以你可以很直观看到：

- 哪些输入能被 `useInput` 直接识别
- 哪些输入只能看到 modifier，不能稳定细分
- 哪些输入根本不属于 `useInput`
- `usePaste` 打开/关闭时，paste 行为怎么变

## 快速开始

### 环境要求

- Node.js >= 22
- pnpm >= 10

### 运行

```bash
pnpm install
pnpm start
```

类型检查：

```bash
pnpm typecheck
```

## 概念讲解

### 第一部分：`useInput` 负责高层键盘语义

`useInput` 的回调会给你两样东西：

```tsx
useInput((input, key) => {
  console.log(input)
  console.log(key)
})
```

- `input`：文本输入
- `key`：特殊键 / modifier 信息

例如方向键、回车、退格、翻页键，通常都能直接从 `key` 读到：

```tsx
useInput((input, key) => {
  if (key.upArrow) {
    console.log("up")
  }

  if (key.return) {
    console.log("enter")
  }

  if (key.pageDown) {
    console.log("page down")
  }
})
```

### 第二部分：paste 不一定走 `useInput`

如果你启用了 `usePaste`：

```tsx
usePaste((value) => {
  console.log("paste:", value)
})
```

那 paste 会优先被 `usePaste` 拿走。

这时你通常会看到：

- `usePaste` 收到整段文本
- `useInput` 没收到那次 paste

如果你把 `usePaste` 关掉，很多终端会把整段 paste 当成一次 `useInput`：

```tsx
useInput((input) => {
  console.log(input)
})
```

这时 `input` 常常直接是一整段字符串，而不是一个字符一个字符进来。

### 第三部分：`stdin.on("data")` 只能说明“底层收到了字节”

这个 Demo 还额外挂了底层监听：

```tsx
stdin.on("data", (data) => {
  console.log(Buffer.from(data).toString("hex"))
})
```

它的意义是：

- 如果这层有字节，说明终端确实发东西了
- 但不代表 `useInput` 一定会给你稳定、高层、可移植的语义

最典型场景：

- 某些按键底层有 escape sequence
- 但 `useInput` 没给专门字段
- 或不同终端给法不一样

所以“raw bytes 能看到” != “`useInput` 可稳定处理”

### 第四部分：kitty keyboard protocol 会影响边界

这个 Demo 在 `render()` 里请求了：

```tsx
kittyKeyboard: {
  mode: "auto",
  flags: ["disambiguateEscapeCodes", "reportEventTypes"],
}
```

目的不是让所有键突然都被支持，而是尽量让终端在支持时提供更细信息。

它对这些歧义场景尤其有帮助：

- `Ctrl+I` 和 `Tab`
- `Esc` 和 `Ctrl+[`
- `Shift+Enter`

但前提是：

- 终端支持 kitty keyboard protocol
- Ink 当前版本也确实把这些信息暴露到了高层 API

所以这类输入在 README 和界面里都被标成“依赖终端”。

## 完整示例

```tsx
import {Box, Text, render, useApp, useInput, usePaste, useStdin} from "ink"
import {type FC, StrictMode, useEffect, useState} from "react"

type InputKey = {
  ctrl?: boolean
  meta?: boolean
  shift?: boolean
  return?: boolean
  escape?: boolean
  tab?: boolean
  backspace?: boolean
  delete?: boolean
  upArrow?: boolean
  downArrow?: boolean
  leftArrow?: boolean
  rightArrow?: boolean
  home?: boolean
  end?: boolean
  pageUp?: boolean
  pageDown?: boolean
  eventType?: string
}

const App: FC = () => {
  const {exit} = useApp()
  const {stdin} = useStdin()
  const [pasteHookEnabled, setPasteHookEnabled] = useState(true)

  useEffect(() => {
    const handleData = (data: Buffer | string): void => {
      const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data)
      console.log("stdin:", chunk.toString("hex"))
    }

    stdin.on("data", handleData)

    return () => {
      stdin.off("data", handleData)
    }
  }, [stdin])

  usePaste(
    (value) => {
      console.log("usePaste:", JSON.stringify(value))
    },
    {isActive: pasteHookEnabled},
  )

  useInput((input, key: InputKey) => {
    console.log("useInput:", JSON.stringify(input), key)

    if (!key.ctrl && !key.meta && !key.shift && input === "q") {
      exit()
      return
    }

    if (!key.ctrl && !key.meta && !key.shift && input === "p") {
      setPasteHookEnabled((currentValue) => !currentValue)
    }
  })

  return (
    <Box flexDirection="column">
      <Text>试字母、方向键、Tab、Enter、Home/End、PageUp/Down、Paste。</Text>
      <Text>p=切 usePaste，q=退出。</Text>
    </Box>
  )
}

render(
  <StrictMode>
    <App />
  </StrictMode>,
  {
    exitOnCtrlC: false,
    kittyKeyboard: {
      flags: ["disambiguateEscapeCodes", "reportEventTypes"],
      mode: "auto",
    },
  },
)
```

## 注意事项

- `useInput` 不是“所有终端输入统一抽象层”
- 它主要适合：
  - 普通字符
  - 常见导航键
  - 常见控制键
- 以下几类最容易踩坑：
  - paste
  - 单独 modifier
  - F 键 / 媒体键
  - 依赖终端协议才能区分的歧义组合键
- 如果界面完全没反应，不一定是代码错，也可能是终端没给稳定语义

## 完整讲解

这个 Demo 想证明的核心很简单：

**`useInput` 很适合处理“常见、稳定、可移植”的键盘输入，但它不是万能输入探针。**

你按普通字符，`useInput` 基本都会收到。  
你按方向键、回车、退格、翻页、Home/End，这类也通常没问题。  
这部分属于 Ink 已经帮你抽好的高层语义。

但一旦进入下面几类，边界就开始出现：

1. **paste**

如果 `usePaste` 开着，paste 通常直接进 `usePaste`，不会再走 `useInput`。  
如果 `usePaste` 关掉，很多终端会把整段 paste 一次性交给 `useInput`。  
也就是说：`useInput` 能不能“处理 paste”，取决于你有没有同时启用更专门的 `usePaste`。

2. **modifier 相关组合**

`Ctrl`、`Meta`、`Shift` 这类信息，很多时候能看到“有 modifier”。  
但你想不想得到更细的区分，比如某些本来会和别的键冲突的组合，往往要看终端是否支持更强协议。

3. **高阶特殊键**

像 F1-F12、媒体键、单独按 Shift/Ctrl/Cmd，这类并不总有稳定高层字段。  
有时底层字节能看到，有时高层没暴露，有时不同终端表现还不一样。  
所以这类不能简单说“支持”或“不支持”，更准确说法是：**依赖终端，且高层 API 不一定稳定。**

4. **鼠标**

这个不该指望 `useInput`。  
它就是键盘输入 hook，不是通用终端事件系统。

所以实际做 TUI 时，建议判断顺序是：

1. 先问：这是普通键盘输入吗？
2. 如果是 paste，优先考虑 `usePaste`
3. 如果你需要原始字节或协议级行为，再看 `useStdin`
4. 如果你要处理歧义组合键，先确认终端是否支持 kitty keyboard protocol

这个 Demo 的界面就是把这几层同时摊开。  
你按一个键，立刻能看到：

- `useInput` 有没有收到
- `usePaste` 有没有拦走
- `stdin` 底层有没有原始字节

这样就能很快判断：  
**是 Ink 高层能处理，还是只能底层观察，还是终端本身就没给出稳定信息。**
