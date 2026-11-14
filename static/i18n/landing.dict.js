/* ============================================================
   랜딩(소개 사이트) 번역 사전 — { "한국어 원문": ["English", "中文(简体)"] }
   · 원문은 화면 글자 그대로 (앞뒤 공백 빼고). data-i18n-html 요소는 innerHTML 통째로.
   · 관리자가 고친 문구 · 새로 쓴 소식은 사전에 없어서 한국어로 보인다.
   · 빠진 문구 찾기: node tools/i18n/check.mjs landing --list
   ============================================================ */
I18N.addAll({
    // ---------------- 머리 · 내비 ----------------
    "VoQuiz — 온디바이스 AI 단어 학습": ["VoQuiz — On-device AI Vocabulary Study", "VoQuiz — 设备端 AI 单词学习"],
    "단어 추출부터 시험 생성, 채점, 예문 첨삭, AI 튜터까지 — 단어 공부의 모든 AI가 브라우저 안에서 실행돼요. 단어장과 답안은 외부 AI로 나가지 않아요.":
        ["From word extraction to test generation, grading, sentence feedback and an AI tutor — all the AI for vocabulary study runs inside your browser. Your wordbooks and answers never go to an outside AI.", "从单词提取到出题、评分、例句批改和 AI 辅导——背单词所需的全部 AI 都在浏览器中运行。单词本和答案不会发送给外部 AI。"],
    "<b>업데이트</b> · TOEFL·SAT 실전 형식 · AI 예문 첨삭 · 6개 언어 단어장 · 이제 <b>누구나 가입</b>할 수 있어요 <a href=\"#news\">소식 보기 →</a>":
        ["<b>Update</b> · TOEFL·SAT test formats · AI sentence feedback · wordbooks in 6 languages · <b>anyone can sign up</b> now <a href=\"#news\">See news →</a>",
         "<b>更新</b> · TOEFL·SAT 实战题型 · AI 例句批改 · 6 种语言单词本 · 现在<b>任何人都能注册</b> <a href=\"#news\">查看动态 →</a>"],
    "기능": ["Features", "功能"],
    "온디바이스": ["On-device", "设备端"],
    "시험·학습": ["Tests & Study", "测验·学习"],
    "소식": ["News", "动态"],
    "시작하기": ["Get started", "开始使用"],

    // ---------------- 히어로 ----------------
    "온디바이스 AI 단어 학습 플랫폼": ["On-device AI vocabulary platform", "设备端 AI 单词学习平台"],
    "내 단어장이 시험지로,": ["Your wordbook becomes a test,", "你的单词本变成试卷，"],
    "기기 안에서만.": ["right on your device.", "全程在设备上。"],
    "단어장 PDF를 올리면 그 단어로 시험지가 만들어지고, 채점까지 끝나요. 단어 추출·출제·채점·첨삭·튜터 전부 <b>당신 브라우저 안의 AI</b>가 해서, 단어장 파일과 답안은 외부 AI로 나가지 않습니다.":
        ["Upload a vocabulary PDF and get a test made from those words — graded, too. Extraction, test writing, grading, feedback and tutoring are all done by <b>the AI inside your browser</b>, so your files and answers never go to an outside AI.",
         "上传单词表 PDF，就能用这些单词生成试卷并完成评分。单词提取、出题、评分、批改和辅导全部由<b>你浏览器里的 AI</b> 完成，单词本文件和答案不会发送给外部 AI。"],
    "무료로 시작하기": ["Start for free", "免费开始"],
    "온디바이스가 뭔가요?": ["What is on-device?", "什么是设备端？"],
    "온디바이스 AI": ["On-device AI", "设备端 AI"],
    "추출·출제·채점·첨삭·튜터 모두 기기 안에서": ["Extraction, tests, grading, feedback and tutoring — all on device", "提取、出题、评分、批改、辅导全在设备上"],
    "단어 학습": ["Vocabulary study", "单词学习"],
    "5가지 시험 · 8가지 학습 모드 · 6개 언어": ["5 test types · 8 study modes · 6 languages", "5 种测验 · 8 种学习模式 · 6 种语言"],
    "오프라인": ["Offline", "离线"],
    "곧 지원": ["coming soon", "即将支持"],
    "모델을 받아두면 인터넷 없이도": ["Download the model once, then study without internet", "下载模型后无需联网也能学习"],
    "외부 AI 서버": ["Outside AI server", "外部 AI 服务器"],
    "답안 전송 안 함": ["Answers not sent", "不发送答案"],
    "내 브라우저 · WebGPU": ["My browser · WebGPU", "我的浏览器 · WebGPU"],
    "<span class=\"mono\">Q3</span> <b>permeate</b>의 뜻을 쓰세요.": ["<span class=\"mono\">Q3</span> Write the meaning of <b>permeate</b>.", "<span class=\"mono\">Q3</span> 写出 <b>permeate</b> 的意思。"],
    "퍼지다, 스며들다": ["to spread through", "渗透，弥漫"],
    "온디바이스 채점 중": ["Grading on device", "设备端评分中"],
    "정답": ["Correct", "正确"],
    "‘spread through’와 뜻이 일치해요.": ["Same meaning as ‘spread through’.", "与 ‘spread through’ 意思一致。"],

    // ---------------- 단어 띠 · 데모 단어 뜻 ----------------
    "스며들다": ["to spread through", "渗透"],
    "피하다": ["to escape", "逃避"],
    "정당성을 입증하다": ["to prove right", "证明正确"],
    "지지하다": ["to support", "支持"],
    "불화": ["conflict", "不和"],
    "특이한": ["peculiar", "特异的"],
    "어디에나 있는": ["found everywhere", "无处不在的"],
    "zànchéng · 찬성하다": ["zànchéng · to agree", "zànchéng · 赞成"],
    "꼼꼼한": ["very careful", "一丝不苟的"],
    "덧없는": ["short-lived", "短暂的"],

    // ---------------- 숫자 ----------------
    "시험 형식": ["test formats", "种测验题型"],
    "TOEFL · SAT · 4지선다 · 주관식": ["TOEFL · SAT · multiple choice · written", "TOEFL · SAT · 四选一 · 主观题"],
    "학습 모드": ["study modes", "种学习模式"],
    "플래시카드부터 게임까지": ["From flashcards to games", "从闪卡到游戏"],
    "외부 AI로 보내는 데이터": ["data sent to outside AI", "发送给外部 AI 的数据"],
    "단어장·답안 모두 기기 안에서 처리": ["Wordbooks and answers stay on device", "单词本和答案都在设备上处理"],
    "단어장 언어": ["wordbook languages", "种单词本语言"],
    "영어 · 중국어 · 일본어 · 스페인어 · 프랑스어 · 독일어": ["English · Chinese · Japanese · Spanish · French · German", "英语 · 中文 · 日语 · 西班牙语 · 法语 · 德语"],

    // ---------------- 기능 (벤토) ----------------
    "단어장 PDF 하나로": ["One vocabulary PDF,", "一份单词表 PDF，"],
    "시험·채점·복습까지.": ["tests, grading and review.", "搞定测验、评分和复习。"],
    "모든 AI가 기기 안에서": ["All the AI on your device", "所有 AI 都在设备上"],
    "단어 추출부터 문제 생성, 채점, 예문 첨삭, 튜터까지 AI 모델이 브라우저 안에서 실행돼요. 서버에는 학습 기록만 남아요.":
        ["From word extraction to test generation, grading, sentence feedback and tutoring, the AI model runs inside your browser. Only your study records stay on the server.", "从单词提取到出题、评分、例句批改和辅导，AI 模型都在浏览器中运行。服务器上只保存学习记录。"],
    "단어 추출": ["Word extraction", "单词提取"],
    "기기 안": ["On device", "设备上"],
    "TOEFL · SAT 문제 생성": ["TOEFL · SAT generation", "TOEFL · SAT 出题"],
    "주관식 채점": ["Written grading", "主观题评分"],
    "예문 첨삭 · AI 튜터": ["Sentence feedback · AI tutor", "例句批改 · AI 辅导"],
    "PDF로 단어 추출 · 6개 언어": ["Extract words from PDFs · 6 languages", "从 PDF 提取单词 · 6 种语言"],
    "단어장 PDF를 올리면 단어·뜻·예문·페이지를 표로 정리해요. 스캔본은 OCR로 읽고, 중국어 병음·일본어 후리가나까지. 뜻은 한국어·영어·일본어·중국어 중에서 골라요.":
        ["Upload a vocabulary PDF and get words, meanings, examples and page numbers in a table. Scans are read with OCR, with pinyin for Chinese and furigana for Japanese. Meanings can be in Korean, English, Japanese or Chinese.", "上传单词表 PDF，单词、词义、例句和页码会整理成表格。扫描件用 OCR 识别，中文附拼音、日语附假名。词义可选韩语、英语、日语或中文。"],
    "불화, 의견 충돌": ["conflict, disagreement", "不和，意见冲突"],
    "5가지 시험 형식": ["5 test formats", "5 种测验题型"],
    "2026 개정 TOEFL·Digital SAT 형식부터 4지선다, 주관식까지.": ["From the 2026 TOEFL and Digital SAT formats to multiple choice and written answers.", "从 2026 新版 TOEFL·Digital SAT 题型到四选一、主观题。"],
    "8가지 학습 모드": ["8 study modes", "8 种学习模式"],
    "플래시카드·가리고 외우기·받아쓰기·게임.": ["Flashcards, cover & recall, dictation, games.", "闪卡、遮住背诵、听写、游戏。"],
    "AI 예문 첨삭": ["AI sentence feedback", "AI 例句批改"],
    "카드를 뒤집고 예문을 쓰면 용법을 짚고 고쳐줘요.": ["Flip a card, write a sentence, and get your usage checked and corrected.", "翻开卡片写例句，AI 会检查用法并帮你修改。"],
    "AI 단어 튜터": ["AI word tutor", "AI 单词辅导"],
    "용법·뉘앙스를 바로 질문. 생각 모드와 대화 기록까지.": ["Ask about usage and nuance on the spot. With thinking mode and chat history.", "随时询问用法和语感，还有思考模式和对话记录。"],
    "진도 리포트": ["Progress reports", "学习报告"],
    "시험지별 성적을 한눈에, 링크·PDF로 공유.": ["Scores by test at a glance, shared by link or PDF.", "各试卷成绩一目了然，可通过链接或 PDF 分享。"],
    "시험지 PDF": ["Test PDFs", "试卷 PDF"],
    "최대 4단 표, 서체·글자 크기, 정답·해설지 별도.": ["Up to 4-column tables, fonts and sizes, separate answer key.", "最多 4 栏表格，可选字体和字号，答案解析另附。"],

    // ---------------- 온디바이스 집중 ----------------
    "AI가 서버가 아니라,<br><span class=\"sky-t\">당신 브라우저 안에</span> 있어요.": ["The AI isn't on a server —<br>it's <span class=\"sky-t\">inside your browser</span>.", "AI 不在服务器上，<br>而在<span class=\"sky-t\">你的浏览器里</span>。"],
    "AI 학습 서비스는 보통 단어장과 답안을 외부 AI 서버로 보내서 처리해요. VoQuiz는 AI 모델(Gemma 4)을 기기로 내려받아 단어 추출·문제 생성·채점·첨삭·튜터를 모두 브라우저 안에서 실행해요.":
        ["AI study services usually send your wordbooks and answers to an outside AI server. VoQuiz downloads the AI model (Gemma 4) to your device and runs extraction, test generation, grading, feedback and tutoring all inside your browser.", "AI 学习服务通常会把单词本和答案发送到外部 AI 服务器处理。VoQuiz 把 AI 模型（Gemma 4）下载到设备上，单词提取、出题、评分、批改和辅导全部在浏览器中运行。"],
    "일반적인 AI 학습 서비스": ["Typical AI study service", "一般的 AI 学习服务"],
    "단어장·답안": ["Wordbooks · answers", "单词本 · 答案"],
    "인터넷": ["Internet", "互联网"],
    "결과": ["Result", "结果"],
    "단어장과 답안 원문이 기기 밖으로 이동해요.": ["Your wordbooks and answers leave your device.", "单词本和答案原文会离开设备。"],
    "VoQuiz 온디바이스": ["VoQuiz on-device", "VoQuiz 设备端"],
    "브라우저 안 AI": ["AI in your browser", "浏览器内 AI"],
    "서버에는 단어장·점수 같은 학습 기록만 저장돼요.": ["Only study records like wordbooks and scores are saved on the server.", "服务器上只保存单词本、分数等学习记录。"],
    "처음 한 번만 내려받기": ["Download once", "只需下载一次"],
    "AI 모델(약 3GB)을 VoQuiz 서버에서 한 번 내려받아 지문(sha256)을 확인한 뒤 브라우저에 저장해요. 다음부터는 바로 실행.":
        ["The AI model (about 3 GB) is downloaded once from the VoQuiz server, its fingerprint (sha256) is checked, and it's stored in your browser. After that it starts right away.", "AI 模型（约 3GB）从 VoQuiz 服务器下载一次，校验指纹（sha256）后保存在浏览器中。之后即可直接运行。"],
    "WebGPU로 실행": ["Runs on WebGPU", "通过 WebGPU 运行"],
    "기기의 GPU로 모델을 돌려서, 서버를 거치지 않고 기기에서 결과가 나와요.": ["The model runs on your device's GPU, so results come from your device without a server.", "模型在设备的 GPU 上运行，结果直接在设备上产生，无需经过服务器。"],
    "데이터 최소 수집": ["Minimal data", "最少数据收集"],
    "학습 기록에 필요한 것만 저장하고, 단어장 파일과 답안 원문은 외부 AI로 보내지 않아요.": ["Only what study records need is stored; wordbook files and raw answers are never sent to an outside AI.", "只保存学习记录所需的内容，单词本文件和答案原文不会发送给外部 AI。"],
    "어디서나 받을 수 있게": ["Available anywhere", "随处可下载"],
    "모델을 해외 CDN이 아닌 VoQuiz 서버에서 직접 배포해 접속 환경에 덜 좌우돼요.": ["The model is served directly from the VoQuiz server, not an overseas CDN, so it depends less on your network.", "模型由 VoQuiz 服务器直接分发，而非海外 CDN，受网络环境影响更小。"],

    // ---------------- 오프라인 ----------------
    "오프라인 · 곧 지원": ["Offline · coming soon", "离线 · 即将支持"],
    "비행기 안에서도,": ["On a plane,", "在飞机上，"],
    "지하철에서도.": ["on the subway.", "在地铁里。"],
    "AI가 기기 안에 있으니 인터넷이 꼭 필요하지 않아요. 모델과 단어장을 한 번 받아두면 연결이 끊겨도 공부를 이어갈 수 있게 준비하고 있어요.":
        ["The AI lives on your device, so you don't strictly need the internet. We're getting ready so that once the model and wordbooks are downloaded, you can keep studying even offline.", "AI 在设备上，所以不一定需要联网。我们正在准备：只要下载好模型和单词本，断网也能继续学习。"],
    "받아둔 단어장으로 학습·시험": ["Study and test with downloaded wordbooks", "用已下载的单词本学习和测验"],
    "오프라인에서도 기기 안 AI 채점": ["On-device AI grading, even offline", "离线也能用设备端 AI 评分"],
    "다시 연결되면 기록 자동 동기화": ["Records sync automatically when you reconnect", "重新联网后自动同步记录"],
    "오늘의 단어": ["Word of the day", "今日单词"],
    "덧없는, 단명하는": ["short-lived, fleeting", "短暂的，转瞬即逝的"],
    "Q2 · 주관식": ["Q2 · Written", "Q2 · 主观题"],
    "<b>meticulous</b>의 뜻은?": ["What does <b>meticulous</b> mean?", "<b>meticulous</b> 的意思是？"],
    "꼼꼼한, 세심한": ["very careful, precise", "一丝不苟，细致"],
    "기기 안 AI 채점 완료": ["Graded by on-device AI", "设备端 AI 评分完成"],
    "연결되면 동기화 · 3건 대기": ["Syncs when online · 3 waiting", "联网后同步 · 3 条待同步"],

    "5가지 형식 + 해설": ["5 formats + explanations", "5 种题型 + 解析"],
    "PDF · 최대 4단 · 서체": ["PDF · up to 4 columns · fonts", "PDF · 最多 4 栏 · 字体"],
    "PDF 자동 추출 · 6개 언어": ["Auto-extract from PDF · 6 languages", "PDF 自动提取 · 6 种语言"],
    "뜻이 맞으면 정답": ["Correct if the meaning matches", "意思对就算正确"],
    "시험지별 성적 · 리포트 공유": ["Scores by test · shareable reports", "各试卷成绩 · 报告分享"],
    "오프라인 곧 지원": ["Offline coming soon", "即将支持离线"],
    // ---------------- 비교 ----------------
    "비교": ["Compare", "对比"],
    "다른 공부법과 뭐가 다를까요?": ["How is it different?", "和其他学习方法有什么不同？"],
    "종이 단어장": ["Paper wordbook", "纸质单词本"],
    "일반 암기 앱": ["Typical flashcard app", "一般背单词 App"],
    "범용 AI 챗봇": ["General AI chatbot", "通用 AI 聊天机器人"],
    "내 교재 단어로 시작": ["Starts from your own textbook", "从自己的教材单词开始"],
    "직접 필기": ["Write by hand", "手写"],
    "직접 입력": ["Type it in", "手动输入"],
    "복사·붙여넣기": ["Copy & paste", "复制粘贴"],
    "실전 형식 문항": ["Real test formats", "实战题型"],
    "없음": ["None", "无"],
    "단순 퀴즈": ["Simple quizzes", "简单测验"],
    "매번 요청": ["Ask every time", "每次都要请求"],
    "스스로": ["Self-check", "自己判断"],
    "철자 일치만": ["Exact spelling only", "仅匹配拼写"],
    "가능": ["Yes", "可以"],
    "단어장·답안이 외부로 안 나감": ["Wordbooks & answers stay private", "单词本和答案不外传"],
    "서비스마다 다름": ["Varies", "因服务而异"],
    "외부 서버 전송": ["Sent to servers", "发送到外部服务器"],
    "출제·학습·기록 한 곳에서": ["Tests, study and records in one place", "出题、学习、记录集于一处"],
    "암기 위주": ["Mostly memorizing", "以背诵为主"],
    "대화가 흩어짐": ["Scattered chats", "对话零散"],
    "인터넷 없이 공부": ["Study without internet", "无需联网学习"],
    "일부": ["Partly", "部分"],
    "연결 필수": ["Needs a connection", "必须联网"],
    "인쇄용 시험지": ["Printable tests", "可打印试卷"],
    "일반적인 경우를 기준으로 한 비교예요.": ["Comparison based on typical cases.", "以一般情况为基准的比较。"],

    // ---------------- 작동 방식 ----------------
    "작동 방식": ["How it works", "使用方式"],
    "올리고, 만들고, 풀면 끝.": ["Upload, create, solve. Done.", "上传、生成、作答，就这么简单。"],
    "올린다": ["Upload", "上传"],
    "단어장 PDF를 올리고 언어만 고르면 <b>기기 안의 AI</b>가 단어·뜻·예문을 읽어 표로 정리해요. 기다리는 동안 다른 학습을 해도 돼요.":
        ["Upload a vocabulary PDF and pick the language — <b>the on-device AI</b> reads the words, meanings and examples into a table. You can keep studying while you wait.", "上传单词表 PDF 并选择语言，<b>设备上的 AI</b> 会读取单词、词义和例句并整理成表格。等待期间可以学习别的内容。"],
    "만든다": ["Create", "生成"],
    "단어장·형식·문항 수만 고르면 내 단어로 시험지가 만들어져요. 4지선다·주관식은 바로, TOEFL·SAT는 <b>기기 안의 AI</b>가 문단을 써요. PDF 인쇄도 돼요.":
        ["Pick a wordbook, format and length to get a test from your own words. Multiple choice and written tests are instant; for TOEFL·SAT, <b>the on-device AI</b> writes the passages. Print as PDF, too.", "选好单词本、题型和题数，就能用自己的单词生成试卷。四选一和主观题立即生成，TOEFL·SAT 由<b>设备上的 AI</b> 撰写段落。也可打印成 PDF。"],
    "푼다": ["Solve", "作答"],
    "제출하면 객관식은 바로, 주관식은 <b>기기 안의 AI</b>가 뜻을 보고 채점해요. 결과는 PDF로 받을 수 있어요.":
        ["Submit and multiple choice is graded instantly, while <b>the on-device AI</b> grades written answers by meaning. Download results as PDF.", "提交后客观题立即评分，主观题由<b>设备上的 AI</b> 按意思评分。结果可下载为 PDF。"],

    // ---------------- 시험 ----------------
    "시험": ["Tests", "测验"],
    "당신의 교재로,": ["Your textbook,", "用你的教材，"],
    "진짜 시험을.": ["a real test.", "做真正的测验。"],
    "형식만 고르면 내 단어로 문항이 만들어져요. TOEFL·SAT는 기기 안의 AI가 문단을 쓰고, 코드가 검사해 믿을 수 있는 문항만 남겨요.":
        ["Pick a format and questions are made from your words. For TOEFL·SAT, the on-device AI writes the passages and code checks them so only reliable questions remain.", "选好题型，就能用你的单词出题。TOEFL·SAT 由设备上的 AI 撰写段落，再由程序检查，只保留可靠的题目。"],
    "2026 개정 Complete the Words · 난이도 3단계": ["2026 Complete the Words · 3 levels", "2026 新版 Complete the Words · 3 级难度"],
    "Words in Context · 빈칸 · 밑줄": ["Words in Context · blank · underline", "Words in Context · 填空 · 划线"],
    "단어 → 뜻": ["Word → Meaning", "单词 → 词义"],
    "4지선다": ["Multiple choice", "四选一"],
    "뜻 → 단어": ["Meaning → Word", "词义 → 单词"],
    "주관식": ["Written", "主观题"],
    "뜻 쓰기 · 기기 내 AI 채점": ["Write the meaning · on-device AI grading", "写词义 · 设备端 AI 评分"],
    "<b>해설</b> 새 증거가 처음의 가설을 뒷받침했으므로 ‘확증하다’의 뜻이다.": ["<b>Explanation</b> The new evidence supported the original hypothesis, so it means ‘to confirm’.", "<b>解析</b> 新证据支持了最初的假设，因此意思是“证实”。"],
    "Digital SAT ‘Words in Context’ 형식 예시예요.": ["An example of the Digital SAT ‘Words in Context’ format.", "Digital SAT “Words in Context” 题型示例。"],

    // ---------------- 학습 ----------------
    "학습": ["Study", "学习"],
    "시험 말고도,": ["Beyond tests,", "除了测验，"],
    "외우는 방법은 많으니까.": ["there are many ways to memorize.", "还有很多背诵方法。"],
    "탭하면 뜻 보기": ["Tap to see the meaning", "点击查看词义"],
    "스며들다, 퍼지다": ["to spread through", "渗透，弥漫"],
    "플래시카드": ["Flashcards", "闪卡"],
    "뒤집고 예문 쓰면 AI 첨삭": ["Flip, write a sentence, get AI feedback", "翻卡写例句，AI 批改"],
    "가리고 외우기": ["Cover & recall", "遮住背诵"],
    "뜻을 가리고 능동 회상": ["Hide meanings, recall actively", "遮住词义主动回忆"],
    "받아쓰기": ["Dictation", "听写"],
    "뜻 보고 단어 타이핑": ["See the meaning, type the word", "看词义输入单词"],
    "짝 맞추기": ["Matching", "配对"],
    "단어 ↔ 뜻": ["Word ↔ Meaning", "单词 ↔ 词义"],
    "스피드 퀴즈": ["Speed quiz", "快速测验"],
    "4지선다를 빠르게": ["Fast multiple choice", "快速四选一"],
    "스펠링": ["Spelling", "拼写"],
    "빈칸 채우며 철자 익히기": ["Learn spelling by filling gaps", "填空练拼写"],
    "예문 채우기": ["Sentence fill", "例句填空"],
    "문장 속 빈칸에 단어": ["Put the word in the sentence", "把单词填入句子"],
    "영영풀이 맞추기": ["Definition match", "英英释义配对"],
    "단어 ↔ 영어 정의": ["Word ↔ English definition", "单词 ↔ 英文释义"],
    "모르는 건 바로 물어보세요.": ["Ask whenever you're stuck.", "不懂就马上问。"],
    "단어의 용법·뉘앙스·예문을 그 자리에서 질문하세요. 전체 화면이나 오른쪽 아래 작은 창에서 쓸 수 있고, 대화 기록은 이 브라우저에만 저장돼요. 어휘와 상관없는 질문에는 답하지 않아 공부에 집중할 수 있어요.":
        ["Ask about a word's usage, nuance and examples on the spot — full screen or in the small window at the bottom right. Chats are saved only in this browser, and it won't answer off-topic questions, so you stay focused.", "随时询问单词的用法、语感和例句。可在全屏或右下角小窗口中使用，对话记录只保存在此浏览器中。与词汇无关的问题不会回答，让你专注学习。"],
    "“elude”랑 “avoid”는 뭐가 달라?": ["What's the difference between “elude” and “avoid”?", "“elude” 和 “avoid” 有什么不同？"],
    "둘 다 ‘피하다’지만 <b>elude</b>는 잡으려는 대상을 교묘하게 <b>빠져나가는</b> 느낌이에요. 예: <i>The thief eluded the police.</i>":
        ["Both mean ‘to keep away from’, but <b>elude</b> suggests cleverly <b>slipping away</b> from someone trying to catch you. e.g. <i>The thief eluded the police.</i>", "两者都有“躲避”的意思，但 <b>elude</b> 更强调巧妙地<b>摆脱</b>想抓住你的人。例：<i>The thief eluded the police.</i>"],

    // ---------------- 소식 ----------------
    "새로워진 것들.": ["What's new.", "最新动态。"],
    "이전": ["Previous", "上一个"],
    "다음": ["Next", "下一个"],
    // 기본 소식 (admin.js DEFAULT_NEWS · index.html 카드)
    "가입": ["Sign-up", "注册"],
    "누구나": ["Open to all", "人人可用"],
    "업데이트": ["Update", "更新"],
    "이제 누구나 가입할 수 있어요": ["Anyone can sign up now", "现在任何人都可以注册了"],
    "비공개 베타를 마치고 가입 키 없이 누구나 가입할 수 있게 됐어요. 이메일로 받은 인증 코드 6자리만 입력하면 바로 시작해요.":
        ["The private beta is over — anyone can sign up without an invite key. Just enter the 6-digit code from your email to start.", "封闭测试已结束，无需邀请码即可注册。只要输入邮件中收到的 6 位验证码就能开始。"],
    "예문": ["Sentences", "例句"],
    "AI 첨삭": ["AI feedback", "AI 批改"],
    "신규": ["New", "新功能"],
    "AI 예문 첨삭, 이제 기기 안에서": ["AI sentence feedback, now on device", "AI 例句批改，现在在设备上完成"],
    "플래시카드를 뒤집고 예문을 쓰면 기기 안의 AI가 용법이 맞는지 짚어주고 자연스러운 문장으로 고쳐줘요. 시험지 PDF도 최대 4단 표 레이아웃으로 촘촘하게 뽑을 수 있어요.":
        ["Flip a flashcard and write a sentence — the on-device AI checks your usage and rewrites it naturally. Test PDFs can now be printed compactly in tables of up to 4 columns.", "翻开闪卡写例句，设备上的 AI 会检查用法并改成自然的句子。试卷 PDF 也可以用最多 4 栏的表格紧凑打印。"],
    "TOEFL·SAT 실전 형식이 나왔어요": ["TOEFL & SAT test formats are here", "TOEFL·SAT 实战题型上线了"],
    "2026 개정 TOEFL 'Complete the Words'(난이도 3단계)와 Digital SAT 'Words in Context'(빈칸·밑줄) 형식을 내 단어로 만들어요. AI가 쓴 문단을 코드가 검사해 믿을 수 있는 문항만 남겨요.":
        ["Build the 2026 TOEFL 'Complete the Words' (3 levels) and Digital SAT 'Words in Context' (blank · underline) formats from your own words. Code checks the AI's passages so only reliable questions remain.", "用自己的单词生成 2026 新版 TOEFL “Complete the Words”（3 级难度）和 Digital SAT “Words in Context”（填空·划线）题型。程序会检查 AI 写的段落，只保留可靠的题目。"],
    "채점": ["Grading", "评分"],
    "뜻으로 채점": ["By meaning", "按意思评分"],
    "주관식을 뜻으로 채점해요": ["Written answers graded by meaning", "主观题按意思评分"],
    "객관식과 빈 답은 코드가 바로, 주관식은 기기 안의 AI가 뜻을 보고 채점해요. AI를 쓸 수 없을 땐 글자 비교로 먼저 채점하고, 나중에 'AI로 다시 채점'할 수 있어요.":
        ["Multiple choice and blanks are graded by code instantly; written answers are graded by meaning by the on-device AI. When AI isn't available, answers are graded by text match first and you can 'Regrade with AI' later.", "客观题和空白答案由程序立即评分，主观题由设备上的 AI 按意思评分。无法使用 AI 时先按文字比对评分，之后可以“用 AI 重新评分”。"],
    "VoQuiz v2 — 모든 AI가 기기 안으로": ["VoQuiz v2 — all AI moves on device", "VoQuiz v2 — 所有 AI 都在设备上"],
    "단어 추출·문제 생성·채점·튜터를 브라우저 안의 Gemma 4가 맡아요. 단어장은 영어·중국어·일본어·스페인어·프랑스어·독일어 6개 언어, AI 튜터는 새 전체 화면과 생각 모드를 갖췄어요.":
        ["Gemma 4 in your browser handles extraction, test generation, grading and tutoring. Wordbooks support 6 languages — English, Chinese, Japanese, Spanish, French and German — and the AI tutor has a new full-screen view and thinking mode.", "浏览器中的 Gemma 4 负责单词提取、出题、评分和辅导。单词本支持英语、中文、日语、西班牙语、法语、德语 6 种语言，AI 辅导新增全屏界面和思考模式。"],
    "8가지 모드": ["8 modes", "8 种模式"],
    "학습 모드가 8가지로": ["Now 8 study modes", "学习模式增加到 8 种"],
    "가리고 외우기·받아쓰기·스피드 퀴즈·스펠링·예문 채우기까지. 단어를 여러 각도로 손에 익히세요.":
        ["Cover & recall, dictation, speed quiz, spelling and sentence fill. Learn words from every angle.", "遮住背诵、听写、快速测验、拼写、例句填空。从多个角度掌握单词。"],
    "리포트": ["Reports", "报告"],
    "링크 공유": ["Share a link", "链接分享"],
    "학부모 리포트 공유 링크": ["Share reports with parents", "家长报告分享链接"],
    "읽기전용 링크 하나로 진도·점수 추이를 공유하세요. 로그인 없이 열립니다.": ["Share progress and score trends with one read-only link. No login needed to open it.", "用一个只读链接分享学习进度和分数趋势，无需登录即可打开。"],

    // ---------------- FAQ ----------------
    "자주 묻는 질문": ["FAQ", "常见问题"],
    "더 궁금한 점은 앱 안 ‘신고하기’로 알려주세요.": ["Anything else? Let us know with ‘Report’ in the app.", "还有疑问请在 App 中通过“反馈”告诉我们。"],
    "어떤 기기·브라우저에서 쓸 수 있나요?": ["Which devices and browsers work?", "可以在哪些设备和浏览器上使用？"],
    "WebGPU를 지원하는 최신 브라우저(Chrome·Edge 등)에서 동작해요. AI가 기기의 GPU로 실행되기 때문이에요.": ["Any up-to-date browser with WebGPU (Chrome, Edge, etc.), because the AI runs on your device's GPU.", "支持 WebGPU 的最新浏览器（Chrome、Edge 等）即可使用，因为 AI 在设备的 GPU 上运行。"],
    "어떤 자료를 올릴 수 있나요?": ["What can I upload?", "可以上传什么资料？"],
    "단어장 PDF를 올릴 수 있어요. 글자가 들어 있는 PDF는 바로 읽고, 스캔·사진으로 만든 PDF는 OCR로 읽어요. 추출 결과는 표로 보여주고, 빼고 싶은 단어는 체크를 해제하면 돼요.":
        ["Vocabulary PDFs. PDFs with text are read directly; scanned or photo PDFs are read with OCR. Results are shown in a table, and you can uncheck any words you don't want.", "可以上传单词表 PDF。含文字层的 PDF 直接读取，扫描或照片 PDF 用 OCR 识别。结果以表格显示，不需要的单词取消勾选即可。"],
    "영어 말고 다른 언어도 되나요?": ["Languages other than English?", "除了英语还支持其他语言吗？"],
    "영어·중국어·일본어·스페인어·프랑스어·독일어 단어장을 지원해요. 중국어는 병음(pinyin), 일본어는 후리가나까지 함께 정리하고, 뜻은 한국어·영어·일본어·중국어 중에서 고를 수 있어요.":
        ["Wordbooks in English, Chinese, Japanese, Spanish, French and German are supported. Chinese includes pinyin and Japanese includes furigana, and meanings can be in Korean, English, Japanese or Chinese.", "支持英语、中文、日语、西班牙语、法语、德语单词本。中文会附拼音，日语会附假名，词义可选韩语、英语、日语或中文。"],
    "AI 모델은 매번 내려받나요?": ["Do I download the AI model every time?", "每次都要下载 AI 模型吗？"],
    "아니요. 처음 한 번(약 3GB) 내려받아 브라우저에 저장해 두고, 다음부터는 저장된 모델로 바로 실행해요. 저장 공간이 필요하면 설정에서 언제든 지울 수 있어요.":
        ["No. It's downloaded once (about 3 GB) and stored in your browser, then runs from there. You can delete it in Settings any time to free up space.", "不用。首次下载（约 3GB）后保存在浏览器中，之后直接使用已保存的模型。需要空间时随时可以在设置中删除。"],
    "인터넷 없이도 쓸 수 있나요?": ["Can I use it without internet?", "没有网络也能用吗？"],
    "오프라인 모드를 준비 중이에요. 모델과 단어장을 한 번 받아두면 연결 없이도 학습·시험·채점을 하고, 다시 연결될 때 기록을 동기화할 예정이에요.":
        ["Offline mode is on the way. Once the model and wordbooks are downloaded, you'll be able to study, take tests and get graded without a connection, and records will sync when you're back online.", "离线模式正在准备中。下载好模型和单词本后，无需联网即可学习、测验和评分，重新联网时会同步记录。"],
    "주관식은 철자만 맞으면 정답인가요?": ["Are written answers graded on spelling only?", "主观题只看拼写是否正确吗？"],
    "아니요. 기기 안의 AI가 뜻을 기준으로 판단해서, 표현이 조금 달라도 의미가 맞으면 정답으로 처리해요. AI를 쓸 수 없을 땐 글자 비교로 먼저 채점하고, 나중에 ‘AI로 다시 채점’할 수 있어요.":
        ["No. The on-device AI judges by meaning, so an answer worded differently is still correct if the meaning matches. When AI isn't available, answers are graded by text match first and you can ‘Regrade with AI’ later.", "不是。设备上的 AI 按意思判断，表达稍有不同但意思正确也算对。无法使用 AI 时先按文字比对评分，之后可以“用 AI 重新评分”。"],
    "지금 바로 가입할 수 있나요?": ["Can I sign up right now?", "现在就能注册吗？"],
    "네. 이메일로 받은 인증 코드 6자리만 입력하면 누구나 바로 시작할 수 있어요.": ["Yes. Anyone can start right away — just enter the 6-digit code sent to your email.", "可以。只要输入邮件中收到的 6 位验证码，任何人都能马上开始。"],

    // ---------------- 마무리 · 꼬리말 ----------------
    "오늘 올린 단어장이,": ["The wordbook you upload today", "今天上传的单词本，"],
    "당신만의 시험이 됩니다.": ["becomes your own test.", "就是你专属的试卷。"],
    "이메일 인증 한 번이면 바로 시작할 수 있어요.": ["Verify your email once and you're in.", "只需验证一次邮箱即可开始。"],
    "올리고, 만들고, 채점까지 — 단어 공부의 모든 AI를 기기 안에서.": ["Upload, create, grade — all the AI for vocabulary study, on your device.", "上传、生成、评分——背单词的全部 AI 都在设备上。"],
    "제품": ["Product", "产品"],
    "신뢰": ["Trust", "信任"],
    "바로가기": ["Links", "快速链接"],
    "앱 열기": ["Open app", "打开 App"],
    "관리자": ["Admin", "管理员"],
    "닫기": ["Close", "关闭"],
});
