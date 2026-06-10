---
agent: Build
model: deepseek/deepseek-v4-flash
base_url: http://192.168.5.10:4096
username: opencode
password: null
extract: false
extract_extensions:
  - .zip
  - .tar
  - .tar.gz
  - .tgz
  - .rar
  - .7z
auto_approve: true
timeout: 600
delay_between_folders: 5
retry_count: 2
output_csv: scores.csv
structured_output:
  type: json_schema
  schema:
    type: object
    properties:
      stuid:
        type: number
        description: 学号
      name:
        type: string
        description: 姓名
      prompts_score:
        type: number
        description: 提示词技巧分 (0-60)
      prompts_tech_score:
        type: number
        description: 提示词专业度分 (0-30)
      prompts_effort_score:
        type: number
        description: 提示词努力度分 (0-30)
      report_score:
        type: number
        description: 报告书写分 (0-20)
      results_score:
        type: number
        description: 预测结果分 (0-20)
      rmse:
        type: number
        description: 均方根误差
      next_month_predict:
        type: number
        description: 下月预测
      score:
        type: number
        description: 总分 (0-100)
      remark:
        type: string
        description: 备注
    required:
      - stuid
      - name
      - prompts_score
      - prompts_tech_score
      - prompts_effort_score
      - report_score
      - results_score
      - rmse
      - next_month_predict
      - score
csv_columns:
  stuid: "学号"
  name: "姓名"
  prompts_score: 提示词技巧
  prompts_tech_score: 提示词专业度
  prompts_effort_score: 提示词努力度
  report_score: 报告书写
  results_score: 预测结果
  rmse: 均方根误差
  next_month_predict: 下月预测
  score: 总分
  remark: 备注
---

# Prompts

你是一位计量经济学老师，你正在为一项“上海车牌拍卖价格预测”的任务给学生打分。请你根据如下准则为每一位学生打分。

## Evaluation Criteria

1. **提示词技巧 （prompts_score）**（60分） “Prompt.md”或者类似名称中包含了学生使用coding agent的提示词记录。如果找不到“Prompt.md”、“Prompts.md”、“prompt.md”、“prompts.md”、“提示词.md”等，该项打分直接判为20分。如果能找到，请从以下维度为学生打分：
   * **提示词专业度 （prompts_tech_score）**（30分），如是否包含了关于如何可能调整使得效果更好的具体技术路线，比如通过样本期选择、加权、变量取对数处理等等技术细节。
   * **提示词努力度 （prompts_effort_score）**（30分），是否经过多轮尝试对模型进行调优？一个简单的准则，如果提示词超过了20条，该项可以设为满分30分；如果小于5条，则该项只有15分；如果只有1条，则该项只有10分。
2. **报告书写 （report_score）**（20分）“Report.md”或者类似名称中包含了学生的报告文本。如果找不到“report.md”、“Reports.md”、“reports.md”、“报告.md”、“论文.md”等，该项打分直接判为0分。如果能找到，请从以下维度为学生打分：
   * 是否包含背景介绍（5分）
   * 是否包含详细的描述性统计（5分）
   * 是否包含详细的标量处理过程（5分）
   * 是否包含详细的模型公式及结果解释（5分）
3. **预测结果 （results_score）**（20分）请从报告中提取出如下数据：
   * 样本外预测的**均方根误差**`RMSE`（rmse）
   * 对于最新的月份的价格预测（next_month_predict）
   * 对于预测结果，如果`RMSE`<300，可以判定得到满分；否则如果`RMSE`<400，可以得到15分；否则，可以得到12分。

**总分（score）**为$prompts_score+report_score+result_score$，但是同时如果有如下情况，需要扣分：

1. 如果提示词中没有数据搜集的过程，最终分数扣10分。
2. 如果出现“许愿式”提示词，比如重复出现“效果不好，请继续改正”，而不提供任何可能的调整方向，最终分数扣10分。

以上如果出现扣分情况，请在**备注（remark）**中予以注明扣分原因（如“无数据搜集过程”、“许愿式提示词”）。

## Folder Contents

学生提交的文件夹结构如下：

{folder_contents}

此外，文件夹使用“学号+姓名+chepai”的形式命名，比如“20251001洪啸军chepai”，其学号为“20251001”，姓名为“洪啸军”。该文件夹名为： {folder_name}  ，请根据该文件夹名提取出**学号**（**stuid**）以及**姓名**（**name**）。

## Important Rules

- Do NOT ask questions or request clarification.
- Do NOT stop and wait for user input.
- Grade based solely on the provided folder contents.
- If information is missing, assign a lower score rather than asking.
- Always return the JSON object with all required fields.

## Instructions

Return your evaluation as a JSON object with the exact field names specified.
