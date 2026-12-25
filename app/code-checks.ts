export const codeGroups=[
 ["数据来源与划分","数据集名称和版本与论文一致|下载入口和文件对应正确|样本数与过滤条件可追溯|重复样本在划分前处理|训练、验证、测试比例与文中一致|同一用户或患者不跨组泄漏|时间序列不使用未来记录|单次交互用户的去向有依据|负样本未混入已知正例|合成数据与真实数据明确分开"],
 ["预处理与泄漏","缺失值填补仅用训练数据估计|归一化参数不取自测试集|特征筛选未使用测试标签|目标编码不暴露自身标签|数据增强未污染验证和测试|重采样在划分之后进行|特征中无标签或答案副本|窗口切片不跨越集合边界|预训练和检索库未混入评测答案|剔除异常值的规则与论文一致"],
 ["模型与训练","核心网络层与结构图一致|损失函数实现与公式一致|正则项实际参与优化|梯度及优化器更新路径有效|训练轮数和批量大小一致|学习率及调度策略一致|冻结和微调范围一致|早停依据来自验证集|检查点保存与加载对应同一模型|论文宣称的关键模块实际被调用"],
 ["评估指标与统计","评估时关闭训练专用操作|预测和标签顺序一致|准确率分母及样本权重正确|精确率与召回率未混淆|F1 合并方式与论文一致|排序指标截断位置和归一化正确|AUC 输入是分数还是硬标签|奖励累计、折扣及量纲一致|置信区间与误差条计算吻合|显著性检验的样本单位正确"],
 ["基线与实验公平性","基线版本与论文引用一致|主方法和基线用同一数据划分|各方法输入特征权限一致|调参预算具备可比性|各方法训练预算可比|各方法评价脚本一致|消融实验只改变目标组件|消融外的参数已恢复|比较对象未被额外降分或截断|不同方法使用同一结果选择准则"],
 ["结果与图表溯源","表格单元格可追溯至运行输出|绘图数值与日志对应|图例与曲线映射正确|坐标缩放和单位与论文一致|平滑方法没有改变展示含义|误差带来自对应实验组|没有跨数据集复用结果文件|没有手工替换异常点|汇总脚本没有遗漏失败运行|摘要的提升幅度能从结果推出"],
 ["随机性与稳健性","随机种子列表与论文一致|数据加载并行进程的随机性受控|初始化权重没有意外复用|独立重复次数与论文一致|多次运行输出文件互不覆盖|均值使用全部有效重复|方差与标准差区分正确|标准误的分母与独立次数对应|不同折之间重置模型与优化器|敏感性实验覆盖论文所述参数范围"],
 ["运行与复现","从入口能追到主实验|运行命令与脚本参数匹配|默认参数与公开配置一致|数据准备步骤足以生成输入|依赖版本可确定|预训练权重来源可追溯|硬件与精度条件已落实|日志包含运行配置和实验编号|从评估到制表的流程完整|示例或调试模式未混入正式实验"]
].map(([name,s],i)=>({name,items:s.split("|").map((label,j)=>({code:"CODE"+String(i*10+j+1).padStart(2,"0"),label}))}));
export const codeItems=codeGroups.flatMap(g=>g.items);
export const scanLabels=["用随机数生成实验成绩","直接写入实验数值","训练时使用测试集","依据测试成绩选模型","训练集与测试集重叠","选择性汇报多次运行","修改模型输出","本机专用路径","运行说明","依赖与环境","随机种子"];
export const codeTotal=codeItems.length+scanLabels.length;
export type LabFile={name:string,size:number,sha:string,code:boolean,lines:number,sent:number,change:string};
type Delta={count:number,examples:string[]};
export type Lab={project:string,student:string,name:string,note:string,version:number,files:LabFile[],removed:string[],lines:number,paperHash:string,zipHash:string,paperChange:string,delta?:{added:Delta,removed:Delta},checks:{label:string,why:string,count:number,na?:boolean,hits:{file:number,line:number,snippet:string}[]}[]};
export type CrossCheck={code:string,status:string,file:number,line:number,basis:string};
export type ProjectRow={id:string,project?:string,version?:number,student?:string,projectName?:string,note?:string,decision?:string};


export const scanNotes=[
 "寻找把随机数直接赋给准确率、奖励或损失等变量的写法，核对是否仅用于模拟。",
 "查找直接写成列表的多项成绩，确认其能追溯到日志，绘图常量本身不能证明有问题。",
 "检查训练和拟合函数是否直接接收名称像测试集的参数。",
 "查看测试成绩是否被拿来提前停止训练、挑模型或选择超参数。",
 "检查测试变量是否直接取自训练变量，后续是否分开仍要核对样本编号。",
 "查找对多次运行或种子成绩直接取极值的写法。",
 "查找给成绩变量直接加减固定小数的操作，确认有无合理校准依据。",
 "识别引用个人目录的常见绝对路径，检查换机器后是否还能找到文件。",
 "寻找非空的 README，具体命令再由论文与代码对照检查。",
 "查找依赖清单、构建脚本和常见环境配置文件。",
 "如发现常见随机操作，检查是否同时能找到设置种子的代码。"
];
