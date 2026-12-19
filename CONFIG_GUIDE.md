# OpenCode Batch Processor - 配置文件详解

## 文件格式

配置文件采用 **YAML Frontmatter + Markdown Body** 的混合格式：

```markdown
---
# YAML 配置区域（元数据）
key: value
---

# Markdown 正文区域（Prompt 模板）

这里是发送给 AI 的提示词...
```

- `---` 之间是 YAML 配置，控制程序行为
- `---` 之后是 Markdown 正文，作为发送给 AI 的提示词模板

---

## YAML 配置项详解

### 1. 基础连接配置

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `base_url` | string | `http://localhost:4096` | OpenCode 服务器地址。如果服务器在其他机器上，修改为对应 IP:端口 |

**示例：**
```yaml
base_url: http://localhost:4096          # 本机默认
base_url: http://192.168.1.100:8080      # 局域网其他机器
base_url: https://opencode.example.com   # 远程服务器
```

### 1.1 服务器认证配置

如果 OpenCode 服务器启用了密码保护（通过 `OPENCODE_SERVER_PASSWORD` 环境变量），需要提供用户名和密码进行 HTTP Basic Auth 认证。

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `username` | string | `opencode` | OpenCode 服务器用户名 |
| `password` | string | `null` | OpenCode 服务器密码。为 null 时不发送认证头 |

**示例：**
```yaml
# 服务器未设置密码（默认情况）
username: opencode
password: null

# 服务器设置了密码
username: opencode
password: my-secret-password

# 自定义用户名
username: admin
password: secure-pass-123
```

**如何知道服务器是否需要密码？**
- 如果启动服务器时设置了 `OPENCODE_SERVER_PASSWORD` 环境变量，则需要提供密码
- 如果连接时返回 `401 Unauthorized` 错误，说明需要认证

**服务器端设置示例：**
```bash
# 启动带密码保护的服务器
OPENCODE_SERVER_PASSWORD=my-secret-password 
opencode serve

# 自定义用户名
OPENCODE_SERVER_USERNAME=admin 
OPENCODE_SERVER_PASSWORD=secure-pass 
opencode serve
```

---

### 2. AI Agent 配置

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `agent` | string | `build` | 使用的 Agent 名称（OpenCode V2 内置 `build`、`plan` 等） |
| `model` | string | `null` | 使用的 AI 模型，格式为 `提供商/模型名` |

**示例：**
```yaml
agent: build
model: anthropic/claude-3-5-sonnet-20241022
# 或
model: kimi/kimi-k2-6
# 或
model: openai/gpt-4o
```

> 注意：`model` 为 null 时，使用 OpenCode 服务器默认配置的模型

---

### 3. 文件解压配置

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `extract` | boolean | `true` | 是否自动解压压缩包 |
| `extract_extensions` | array | `[.zip, .tar, .tar.gz, .tgz, .rar, .7z]` | 需要解压的文件扩展名列表 |

**示例：**
```yaml
# 场景1：输入是压缩包文件夹，需要自动解压
extract: true
extract_extensions:
  - .zip
  - .tar.gz

# 场景2：输入已经是解压好的文件夹，无需解压
extract: false
```

**支持的压缩格式：**
- `.zip` - ZIP 格式（原生支持）
- `.tar` / `.tar.gz` / `.tgz` - TAR 格式（原生支持）
- `.rar` - RAR 格式（需要安装 `unrar` 命令）
- `.7z` - 7-Zip 格式（需要安装 `7z` 命令）

---

### 4. 文件读取配置

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `include_patterns` | array | `["**/*"]` | 要读取的文件匹配模式 |
| `exclude_patterns` | array | 见下 | 要忽略的文件匹配模式 |
| `max_file_size` | number | `1048576` (1MB) | 单个文件最大读取大小（字节） |
| `max_total_size` | number | `10485760` (10MB) | 所有文件总计最大读取大小（字节） |

**默认排除的文件：**
```yaml
exclude_patterns:
  - '*.pyc'           # Python 编译文件
  - '__pycache__/*'   # Python 缓存
  - '.git/*'          # Git 仓库
  - '.env'            # 环境变量文件
  - '*.env'           # 环境变量文件
  - '*.dta'           # Stata 数据文件
  - '*.csv'           # CSV 数据文件
  - 'node_modules/*'  # Node.js 依赖
  - '.DS_Store'       # macOS 系统文件
  - 'Thumbs.db'       # Windows 系统文件
```

**示例 - 只读取代码和文档：**
```yaml
include_patterns:
  - '**/*.md'
  - '**/*.py'
  - '**/*.js'
  - '**/*.txt'
exclude_patterns:
  - 'node_modules/*'
  - '.git/*'
```

> 模式使用 `gitignore` 语法，`**` 表示任意层级目录

---

### 5. 权限自动处理配置

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `auto_approve` | boolean | `true` | 是否自动批准 Agent 的权限请求 |
| `timeout` | number | `300` | 单个文件夹评分超时时间（秒） |
| `delay_between_folders` | number | `0` | 处理文件夹之间的延迟时间（秒），0 表示不延迟 |
| `retry_count` | number | `0` | 处理失败时的重试次数（0 = 不重试），每次重试间隔 10 秒 |

**说明：**
- Agent 在执行任务时可能会请求权限（如文件编辑、命令执行等）
- `auto_approve: true` 会自动批准所有权限，避免程序卡死等待
- `timeout` 防止某个文件夹处理时间过长导致整体阻塞
- `delay_between_folders` 用于防止触发模型提供商的 API 频率限制
- `retry_count` 用于处理临时网络错误或 API 限流，每次重试等待 10 秒

**示例：**
```yaml
# 全自动模式（推荐用于批量处理）
auto_approve: true
timeout: 300
delay_between_folders: 0
retry_count: 0

# 手动模式（需要人工介入审批权限）
auto_approve: false
timeout: 600

# 防止 API 频率限制（每处理完一个文件夹等待 5 秒）
delay_between_folders: 5

# 网络不稳定时启用重试（失败后立即等待 10s，然后重试最多 3 次）
retry_count: 3
```

---

### 6. 输出字段配置（重要）

旧版本需要分别维护 `structured_output.schema.properties`（字段类型、描述、必填）和 `csv_columns`（CSV 表头），同样的字段要写两遍。现在统一使用 `output_fields` 一次定义：

| 字段 | 类型 | 说明 |
|------|------|------|
| 字段名（如 `format_score`） | object | 结果 JSON 的字段名 |
| `type` | string | JSON 类型：`number` / `string` / `boolean` / `array` / `object` |
| `description` | string | 字段名称/含义，既写入发送给 AI 的格式说明，也默认作为 CSV 列标题 |
| `required` | boolean | 可选，默认 `true`；设为 `false` 表示非必填字段 |
| `column` | string | 可选覆盖项；只有希望 CSV 表头与 `description` 不同时才需要设置 |

**示例 - 评分四个维度并直接使用中文 `description` 作为 CSV 表头：**
```yaml
output_fields:
  format_score:
    type: number
    description: 格式评分
  prompt_effort_score:
    type: number
    description: Prompt努力评分
  core_prediction:
    type: number
    description: 核心预测评分
  report_score:
    type: number
    description: 报告评分
  remark:
    type: string
    description: 备注
    required: false
```

**工作原理：**
1. 程序根据 `output_fields` 自动生成 JSON Schema，并将格式要求追加到用户 prompt 尾部
2. AI 返回符合该结构的 JSON 数据
3. 程序自动解析 JSON，提取各个字段作为 CSV 列
4. CSV 列顺序与 `output_fields` 定义顺序一致

> 兼容性：旧的 `structured_output` + `csv_columns` 写法仍然支持；当未配置 `output_fields` 时会按旧逻辑处理。

**常见字段类型：**
- `type: number` - 数字（整数或小数）
- `type: string` - 字符串
- `type: boolean` - 布尔值
- `type: array` - 数组
- `type: object` - 嵌套对象

---

### 7. CSV 导出配置

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `output_csv` | string | `results.csv` | 输出 CSV 文件名 |
| `csv_columns` | object | `null` | 内置列（如 `folder_name`、`folder_path`、`error`）的表头映射；结果字段表头直接使用 `output_fields.<字段>.description`（或可选 `column`） |

**示例：**
```yaml
output_csv: results.csv
output_fields:
  format_score:
    type: number
    description: 格式评分
  report_score:
    type: number
    description: 报告评分

csv_columns:
  folder_name: "文件夹名称"
  folder_path: "文件夹路径"
```

**CSV 输出示例：**
```csv
文件夹名称,文件夹路径,格式评分,报告评分
张三,/data/张三,85,88
李四,/data/李四,92,91
```

---

## Markdown 正文（Prompt 模板）

YAML 配置后面的 Markdown 内容就是**发送给 AI 的提示词模板**。

### 可用变量

程序会在发送前替换以下占位符：

| 占位符 | 替换内容 | 示例 |
|--------|----------|------|
| `{folder_name}` | 当前处理的文件夹名称 | `20251001洪啸军chepai` |
| `{folder_path}` | 当前处理的文件夹完整路径 | `/data/Example/files/20251001洪啸军chepai` |
| `{folder_contents}` | 文件夹内所有文本文件的内容拼接 | （文件列表和内容） |

### 最佳实践

**1. 明确评分标准**
在 prompt 中清楚说明每个维度的评分标准：

```markdown
## 评分标准

1. **格式评分 (format_score)**：
   - 90-100：格式完美，结构清晰
   - 70-89：格式基本正确，小瑕疵
   - 50-69：格式有明显问题
   - 0-49：格式混乱或缺失

2. **Prompt 努力评分 (prompt_effort_score)**：
   - 评估学生对 prompt engineering 的投入程度
```

**2. 强制输出格式**
```markdown
## 输出要求

必须返回以下 JSON 格式（不要添加任何其他文字）：
{
  "format_score": <0-100的数字>,
  "prompt_effort_score": <0-100的数字>,
  "core_prediction": <0-100的数字>,
  "report_score": <0-100的数字>
}
```

**3. 禁止中断**
```markdown
## 重要规则

- 不要询问任何问题
- 不要要求补充信息
- 基于现有材料直接评分
- 如果缺少信息，给低分而不是询问
```

---

## 完整配置示例

```markdown
---
agent: build
model: anthropic/claude-3-5-sonnet-20241022
base_url: http://localhost:4096
extract: true
extract_extensions:
  - .zip
  - .tar.gz
auto_approve: true
timeout: 300
output_csv: results.csv
output_fields:
  format_score:
    type: number
    description: 格式评分
  code_quality:
    type: number
    description: 代码质量
  report_score:
    type: number
    description: 报告评分
  comments:
    type: string
    description: 评语
    required: false
csv_columns:
  folder_name: "学生姓名"
  folder_path: "文件夹路径"
---

# 作业评分

你是一位严格的作业评分老师。请根据文件夹中的内容评分。

## 评分维度

1. **格式评分 (format_score)**：检查报告结构、排版
2. **代码质量 (code_quality)**：检查代码规范、注释
3. **报告评分 (report_score)**：检查分析深度、结论

## 文件夹内容

{folder_contents}

## 要求

- 直接评分，不要问问题
- 必须返回 JSON 格式
- 如果有代码文件请重点检查
```

---

## 常见问题

### Q1: 如何知道哪些模型可用？
启动 OpenCode 后访问 `http://localhost:4096`，在 Web 界面查看可用模型列表。

### Q2: 评分不准确怎么办？
在 prompt 中增加更详细的评分标准和示例：
```markdown
## 评分示例

格式评分为 90 分的情况：
- 有清晰的标题和目录
- 使用了规范的引用格式
...
```

### Q3: 如何只处理特定类型的文件？
修改 `include_patterns`：
```yaml
include_patterns:
  - '**/*.md'      # 只读取 Markdown
  - '**/*.py'      # 和 Python 文件
```

### Q4: 输出 CSV 列的顺序？
CSV 列顺序固定为：
1. `folder_name`
2. `folder_path`
3. `output_fields` 中定义的字段（按定义顺序，旧配置为 `structured_output` 属性）
4. `error`（如果出错）

### Q5: 如何处理嵌套压缩包？
目前只解压一层。如果压缩包内还有压缩包，需要手动处理或分多次运行。
