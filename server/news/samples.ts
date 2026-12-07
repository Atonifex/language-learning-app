/**
 * Six built-in sample stories so the News Desk works with no API key and no network
 * (mock mode, tests, first run on a plane). They are ORIGINAL practice texts written
 * for Primer, clearly marked as fictional samples in the English context note, and
 * they are never presented as real reporting: the UI hides "Read the original" for
 * them and shows a "Sample" chip.
 *
 * Each sample has a B1 body (~250 characters) and a B2 body (~400 characters) that
 * tell the same story, so the same 3 questions work at both levels. Topics cover all
 * five News Desk topics, and the outlet type is the kind of outlet that would
 * typically run such a story (used only to demo the neutral outlet chip).
 */
import type { GradedVersion, NewsItem } from "@/lib/schemas";
import { capExcerpt } from "./text";

type Q = GradedVersion["questions"][number];

export type SampleStory = {
  id: string;
  topic: NewsItem["topic"];
  outletType: NewsItem["outletType"];
  title: string;
  b1: string;
  b2: string;
  vocabB1: GradedVersion["keyVocab"];
  vocabB2Extra: GradedVersion["keyVocab"];
  questions: Q[];
  discussion: GradedVersion["discussionPrompt"];
  contextEn: string;
};

const SAMPLE_NOTE = " (Primer sample story written for practice, not a real news report.)";

export const SAMPLE_STORIES: SampleStory[] = [
  {
    id: "hefei-elevator",
    topic: "local",
    outletType: "state_media",
    title: "合肥一个老小区装上了电梯",
    b1: "合肥有一个三十多年的老小区，楼房只有六层，没有电梯。住在这里的很多老人腿脚不方便，每天上下楼都很辛苦。今年，社区和居民一起商量，决定给每栋楼加装电梯。费用由政府补贴一部分，剩下的由居民按楼层出钱，住得越高，出得越多。一开始，住一楼的居民不太同意，因为电梯对他们没什么用，还可能挡住阳光。经过好几次开会讨论，大家终于达成了一致。现在电梯已经开始使用了，八十岁的王奶奶说：“以前一个星期只下一次楼，现在每天都能出去散步了。”王奶奶的儿子也说，现在他不用每天担心妈妈了。社区工作人员说，明年还会有更多老楼装电梯。",
    b2: "在合肥一个建于上世纪九十年代的老小区里，六层高的居民楼一直没有电梯。随着居民年龄越来越大，“上下楼难”成了很多家庭的心病。今年，社区牵头，组织居民协商加装电梯的方案：政府补贴一部分费用，其余由居民按楼层分摊，楼层越高，分摊越多。不过，方案并没有一开始就得到所有人的支持。住在一楼的居民认为，电梯对自己几乎没有好处，反而可能影响采光和通风，噪音也是个问题。为了照顾他们的利益，社区请设计师调整了电梯的位置，并承诺定期检查噪音。经过五轮协商，整栋楼终于签字同意。社区负责人表示，明年还计划为附近另外十几栋楼加装电梯，并会把这次协商的经验整理出来，供其他小区参考。如今电梯已经投入使用，八十岁的王奶奶感慨地说：“以前一个星期才下一次楼，现在每天都能下楼晒太阳、跟老邻居聊天了。”她的儿子也说，自己终于不用每天担心母亲在楼梯上摔倒了。类似的改造正在全国许多城市推进，但如何平衡不同居民的利益，仍然是最难的一步。",
    vocabB1: [
      { zh: "老小区", pinyin: "lǎo xiǎoqū", en: "old residential compound" },
      { zh: "腿脚不方便", pinyin: "tuǐjiǎo bù fāngbiàn", en: "to have trouble walking" },
      { zh: "加装", pinyin: "jiāzhuāng", en: "to retrofit, install as an addition" },
      { zh: "补贴", pinyin: "bǔtiē", en: "subsidy; to subsidise" },
      { zh: "达成一致", pinyin: "dáchéng yízhì", en: "to reach agreement" },
    ],
    vocabB2Extra: [
      { zh: "协商", pinyin: "xiéshāng", en: "to consult and negotiate" },
      { zh: "分摊", pinyin: "fēntān", en: "to split (a cost)" },
      { zh: "采光", pinyin: "cǎiguāng", en: "natural light (in a building)" },
      { zh: "心病", pinyin: "xīnbìng", en: "a constant worry" },
    ],
    questions: [
      { q: "电梯的费用是怎么解决的？", options: ["政府全部出钱", "每家出一样多的钱", "政府补贴一部分，居民按楼层分摊", "开发商出钱"], answer: 2, why: "The story says the government pays part and residents split the rest by floor: 住得越高，出得越多 (the higher you live, the more you pay)." },
      { q: "为什么一楼的居民一开始不同意？", options: ["电梯对他们用处不大，还可能挡住阳光", "他们觉得电梯太贵了", "他们不喜欢邻居", "他们马上要搬家"], answer: 0, why: "Ground-floor residents hardly need a lift and worried it would block their light (挡住阳光 / 影响采光)." },
      { q: "王奶奶的生活有什么变化？", options: ["她搬到了新小区", "她不再跟邻居聊天", "她开始坐公交上班", "她现在每天都能下楼"], answer: 3, why: "以前一个星期只下一次楼，现在每天都能出去: once a week before, every day now." },
    ],
    discussion: { zh: "如果你住在一楼，你会同意加装电梯吗？为什么？", en: "If you lived on the ground floor, would you agree to adding the lift? Why?" },
    contextEn: "Millions of Chinese flats built in the 1980s and 90s are in five- or six-storey blocks with no lift. Since 2019 a national 'old compound renovation' (老旧小区改造) programme has funded upgrades, and adding lifts is both the most popular and the most argued-over part, because the residents of a block must agree among themselves. Hefei is the capital of Anhui province." + SAMPLE_NOTE,
  },
  {
    id: "ai-shop-service",
    topic: "business_tech",
    outletType: "commercial",
    title: "越来越多小店用AI回答顾客问题",
    b1: "在杭州开网店的小李，以前每天晚上都要回复几百条顾客消息，常常忙到半夜。去年，他开始用AI客服。顾客问“什么时候发货”“有没有大一号的”这样的问题，AI几秒钟就能回答。小李说，现在他有更多时间设计新产品了。不过，也有顾客不喜欢跟机器聊天。一位顾客说：“我问了三遍，它都没听懂我的意思。”所以小李还是每天看一遍聊天记录，遇到复杂的问题，就自己回复。他说：“机器回答得快，可是顾客有时候需要的是一个真正理解他们的人。”另外，也有顾客担心自己的聊天记录不安全。",
    b2: "在杭州经营一家服装网店的小李，过去每天晚上都要回复几百条顾客消息，经常忙到凌晨。去年，他花每月几百块钱，接入了一套AI客服系统。像“什么时候发货”“这件有没有大一号”“能不能开发票”这类重复性的问题，AI几秒钟就能给出答案，而且全天在线。小李算了一笔账：店里的回复速度快了，退货率也有所下降，他终于有时间去研究面料、设计新款了。不过，AI并不是万能的。有顾客抱怨说，自己问了三遍，机器人还是答非所问，最后干脆不买了。还有人担心自己的聊天记录会被拿去做别的用途。对此，小李的做法是“人机配合”：简单问题交给AI，复杂的投诉和售后问题由他亲自处理，并且每天抽查聊天记录。他说：“机器回答得再快，也比不上一个真正理解顾客的人。”据他观察，身边开网店的朋友几乎都开始用类似的工具了。业内人士认为，对小商家来说，AI的价值不在于取代人，而在于把人从重复劳动中解放出来。",
    vocabB1: [
      { zh: "网店", pinyin: "wǎngdiàn", en: "online shop" },
      { zh: "客服", pinyin: "kèfú", en: "customer service" },
      { zh: "发货", pinyin: "fā huò", en: "to ship an order" },
      { zh: "回复", pinyin: "huífù", en: "to reply" },
      { zh: "聊天记录", pinyin: "liáotiān jìlù", en: "chat history" },
    ],
    vocabB2Extra: [
      { zh: "重复性", pinyin: "chóngfùxìng", en: "repetitive" },
      { zh: "答非所问", pinyin: "dá fēi suǒ wèn", en: "to give an answer that misses the question" },
      { zh: "售后", pinyin: "shòuhòu", en: "after-sales (service)" },
      { zh: "取代", pinyin: "qǔdài", en: "to replace" },
    ],
    questions: [
      { q: "小李为什么开始用AI客服？", options: ["他想开一家实体店", "顾客要求他用AI", "每天要回复很多消息，太忙了", "他不会打字"], answer: 2, why: "He used to answer hundreds of messages every night until very late (常常忙到半夜), so the AI took over the repetitive questions." },
      { q: "有的顾客对AI客服有什么不满？", options: ["AI听不懂他们的问题", "价格太贵", "AI回复太慢", "AI只会说英文"], answer: 0, why: "One customer asked three times and it still didn't understand (没听懂我的意思 / 答非所问)." },
      { q: "小李现在怎么处理复杂的问题？", options: ["全部交给AI", "自己亲自回复", "不回复", "请朋友帮忙"], answer: 1, why: "遇到复杂的问题，就自己回复: simple questions go to the AI, complex ones he handles himself." },
    ],
    discussion: { zh: "你愿意跟AI客服聊天吗？什么问题你更想找真人？", en: "Would you chat with an AI customer-service agent? Which questions would you rather ask a real person?" },
    contextEn: "China has the world's largest e-commerce market, and millions of very small shops on platforms such as Taobao and Douyin handle customer service by chat. Since 2023, cheap AI chat services built on Chinese large language models have spread quickly among small sellers. Hangzhou, home of Alibaba, is the centre of this world." + SAMPLE_NOTE,
  },
  {
    id: "students-plastic",
    topic: "china_us",
    outletType: "international",
    title: "中美大学生一起做“减塑”项目",
    b1: "这个学期，上海一所大学和美国加州的一所大学合作，让两国学生一起做一个环保项目。二十名学生分成五个小组，每个小组都有中国学生和美国学生。他们要调查自己学校每天用多少塑料，然后想办法减少。因为有时差，一边是早上，另一边是晚上，所以开会不太方便。学生们就用共享文档和语音消息交流。一名美国学生说，她以前不知道中国的外卖这么多，也没想到上海早就开始垃圾分类了。最后，每个小组都要做一个报告。有一个小组建议学校食堂不再用塑料吸管，两所学校都同意试一试。学生们说，下学期还想继续合作。",
    b2: "这个学期，上海一所大学与美国加州的一所大学联合开设了一门线上课程，让两国学生共同完成一个“校园减塑”项目。二十名学生被分成五个小组，每组都有中美双方的成员。他们首先要调查各自校园每天的塑料使用量，再一起设计减少塑料的方案。十几个小时的时差给合作带来了不少麻烦：一方刚起床，另一方已经准备睡觉了。为此，学生们主要依靠共享文档和语音留言来沟通，每周只安排一次视频会议。一名美国学生坦言，她原本以为中国学生在讨论中会比较安静，没想到大家都很积极；她也是第一次了解到，上海早在几年前就开始强制垃圾分类。一名中国学生则表示，这次合作让他发现，两国年轻人关心的问题其实差不多。学期末，各小组要用中英两种语言做汇报。其中一个小组提出的“食堂停用一次性塑料吸管”的建议，已经被两所学校同时采纳，并将在下学期试行。在两国关系起伏不定的背景下，这类小规模的民间交流显得格外难得。",
    vocabB1: [
      { zh: "合作", pinyin: "hézuò", en: "to cooperate" },
      { zh: "环保", pinyin: "huánbǎo", en: "environmental protection" },
      { zh: "时差", pinyin: "shíchā", en: "time difference" },
      { zh: "共享文档", pinyin: "gòngxiǎng wéndàng", en: "shared document" },
      { zh: "垃圾分类", pinyin: "lājī fēnlèi", en: "waste sorting" },
    ],
    vocabB2Extra: [
      { zh: "坦言", pinyin: "tǎnyán", en: "to admit frankly" },
      { zh: "起伏不定", pinyin: "qǐfú búdìng", en: "to go up and down, be unsettled" },
      { zh: "民间交流", pinyin: "mínjiān jiāoliú", en: "people-to-people exchange" },
      { zh: "格外", pinyin: "géwài", en: "especially" },
    ],
    questions: [
      { q: "学生们要做什么项目？", options: ["一起学习英语", "研究美国历史", "开一家外卖店", "调查并减少学校的塑料使用"], answer: 3, why: "They survey how much plastic their campus uses each day and design ways to cut it (调查…然后想办法减少)." },
      { q: "合作中最大的困难是什么？", options: ["有时差，开会不方便", "语言不通", "没有电脑", "老师不同意"], answer: 0, why: "One side is waking up while the other is going to bed, so meetings are hard (因为有时差…开会不太方便)." },
      { q: "美国学生对上海的什么事情感到意外？", options: ["上海没有外卖", "上海早就开始垃圾分类了", "上海没有大学", "上海学生不用手机"], answer: 1, why: "She hadn't realised Shanghai already had (compulsory) waste sorting: 没想到上海早就开始垃圾分类了." },
    ],
    discussion: { zh: "你觉得普通人之间的交流能改善两个国家的关系吗？", en: "Do you think exchanges between ordinary people can improve relations between two countries?" },
    contextEn: "US–China student exchange shrank sharply after 2020 because of the pandemic, visa restrictions and political tension. Online joint courses became a cheap way to keep contact between campuses. Shanghai made household waste sorting compulsory in July 2019, one of the first Chinese cities to do so." + SAMPLE_NOTE,
  },
  {
    id: "chengdu-teahouse",
    topic: "travel_culture",
    outletType: "commercial",
    title: "成都老茶馆里来了年轻人",
    b1: "在成都，喝茶不只是喝茶，也是一种生活方式。以前，老茶馆里大多是退休的老人，他们一坐就是一下午，聊天、打牌、听川剧。最近几年，很多年轻人也开始去老茶馆。有的人带着电脑在那儿工作，有的人跟朋友一起“摆龙门阵”，就是四川话里的聊天。一杯茶只要十几块钱，可以坐很久，比咖啡馆便宜多了。茶馆老板说，年轻人来了以后，生意好了，但他还是希望保留老茶馆的味道。很多老人也不介意，他们说年轻人来了，茶馆更热闹了。一位从上海来的游客说：“在这里，时间好像过得特别慢。”",
    b2: "在成都，喝茶从来不只是为了解渴，而是一种慢节奏的生活方式。过去，街边的老茶馆几乎是退休老人的天下：竹椅、盖碗茶，一坐就是一下午，聊天、打牌、听川剧，偶尔还有采耳师傅在桌子之间走来走去。近几年，这些老茶馆却悄悄迎来了另一批客人：年轻人。有人带着笔记本电脑来远程办公，有人约上三五好友“摆龙门阵”，也就是四川话里的闲聊。一杯茶十几块钱，可以随时续水，待上大半天，比城里动不动就三四十块的咖啡馆实惠得多。有意思的是，不少老茶客也乐见其成：年轻人来了，茶馆更热闹了，他们还能跟年轻人学学怎么用手机点外卖。一位从上海来的游客说：“在这里，时间好像过得特别慢。”在社交媒体上，“去老茶馆躺平”甚至成了热门话题。对此，一位经营了二十多年茶馆的老板既高兴又有点担心：年轻人带来了新生意，但如果为了迎合网红打卡，把竹椅换成沙发，老茶馆的味道可能就没了。在他看来，茶馆真正吸引人的，是那种不着急的人情味。",
    vocabB1: [
      { zh: "生活方式", pinyin: "shēnghuó fāngshì", en: "way of life" },
      { zh: "退休", pinyin: "tuìxiū", en: "to retire" },
      { zh: "摆龙门阵", pinyin: "bǎi lóngménzhèn", en: "to chat (Sichuanese)" },
      { zh: "保留", pinyin: "bǎoliú", en: "to keep, preserve" },
      { zh: "生意", pinyin: "shēngyi", en: "business, trade" },
    ],
    vocabB2Extra: [
      { zh: "盖碗茶", pinyin: "gàiwǎnchá", en: "tea in a lidded bowl" },
      { zh: "实惠", pinyin: "shíhuì", en: "good value" },
      { zh: "迎合", pinyin: "yínghé", en: "to cater to" },
      { zh: "人情味", pinyin: "rénqíngwèi", en: "human warmth" },
    ],
    questions: [
      { q: "“摆龙门阵”是什么意思？", options: ["下象棋", "喝酒", "聊天", "唱川剧"], answer: 2, why: "The text explains it right away: 就是四川话里的聊天 (it's Sichuanese for chatting)." },
      { q: "年轻人为什么喜欢去老茶馆？", options: ["茶馆有免费的饭", "便宜，可以坐很久", "茶馆里可以看电影", "老板是他们的朋友"], answer: 1, why: "A cup of tea costs about ten yuan and you can stay for hours, much cheaper than a café (比咖啡馆便宜多了)." },
      { q: "茶馆老板担心什么？", options: ["老茶馆的味道会没了", "年轻人不付钱", "茶叶太贵", "老人不来了"], answer: 0, why: "He's glad for the business but hopes to keep the old teahouse feel (希望保留老茶馆的味道)." },
    ],
    discussion: { zh: "你的家乡有没有像成都茶馆这样让人放松的地方？跟我说说。", en: "Is there a place in your hometown as relaxing as a Chengdu teahouse? Tell me about it." },
    contextEn: "Chengdu, the capital of Sichuan, is known across China for its slow pace of life and its teahouses. 摆龙门阵 (bǎi lóngménzhèn) is the Sichuanese expression for chatting, and ear-cleaning masters (采耳) working the tables are a famous local sight. 网红打卡 means visiting a place mainly to post photos online, and 躺平 ('lying flat') is slang for opting out of the rat race." + SAMPLE_NOTE,
  },
  {
    id: "county-coffee",
    topic: "society",
    outletType: "state_media",
    title: "年轻人回县城开咖啡店",
    b1: "二十八岁的小周在上海工作了五年，去年决定回到安徽老家的县城。他用自己的存款开了一家小咖啡店。很多亲戚不理解：“在大城市工作多好，为什么要回来？”小周说，上海的房租太贵，工作压力也大，在县城生活更轻松，还能照顾父母。刚开始，县城里喝咖啡的人不多，他就加了一些本地特色，比如用当地的茶做“茶咖”。现在店里周末经常坐满了人，很多是跟他一样回乡的年轻人。小周说，他不知道自己会不会一直留在县城，但是现在他觉得很快乐。他的父母也很高兴，因为每个周末都能看到儿子。",
    b2: "二十八岁的小周在上海一家互联网公司工作了五年，去年却做了一个让亲戚们意外的决定：辞职回到安徽老家的县城，用存款开一家小咖啡店。“在大城市干得好好的，回来干什么？”这是他听到最多的问题。小周的回答很实在：上海房租高、通勤时间长，工作压力也越来越大；而在县城，生活成本低，离父母近，他也能按自己的节奏过日子。当然，创业并不容易。开店头几个月，县城里习惯喝咖啡的人寥寥无几，有时候一天只卖出十几杯。小周没有放弃，而是把本地元素加进去，比如用当地的绿茶调出“茶咖”，还在店里办读书会和小型音乐会。慢慢地，咖啡店成了县城年轻人聚会的地方，周末经常一座难求。被问到将来会不会再回上海，小周笑着说：“不好说，但至少现在，我每天下班都能陪父母吃饭。”近年来，选择回到县城就业、创业的年轻人明显增多。有人把这看作“逃离大城市”，也有人认为，这是年轻人在重新思考什么才是理想的生活。",
    vocabB1: [
      { zh: "县城", pinyin: "xiànchéng", en: "county town" },
      { zh: "存款", pinyin: "cúnkuǎn", en: "savings" },
      { zh: "房租", pinyin: "fángzū", en: "rent" },
      { zh: "压力", pinyin: "yālì", en: "pressure, stress" },
      { zh: "本地特色", pinyin: "běndì tèsè", en: "local character, local speciality" },
    ],
    vocabB2Extra: [
      { zh: "通勤", pinyin: "tōngqín", en: "to commute" },
      { zh: "创业", pinyin: "chuàngyè", en: "to start a business" },
      { zh: "寥寥无几", pinyin: "liáoliáo wú jǐ", en: "very few" },
      { zh: "一座难求", pinyin: "yí zuò nán qiú", en: "hard to get a seat" },
    ],
    questions: [
      { q: "小周为什么离开上海？", options: ["他被公司开除了", "他不喜欢上海菜", "他要回去上大学", "房租贵、压力大，也想离父母近"], answer: 3, why: "He names high rent, stress, and being able to look after his parents (还能照顾父母)." },
      { q: "刚开店的时候遇到什么问题？", options: ["县城喝咖啡的人很少", "没有钱装修", "找不到员工", "店的位置太远"], answer: 0, why: "At first few people in the county town drank coffee (喝咖啡的人不多 / 寥寥无几)." },
      { q: "小周用什么办法吸引顾客？", options: ["所有咖啡打五折", "加入本地特色，比如茶咖", "送免费蛋糕", "只在晚上开门"], answer: 1, why: "He added local touches such as a 'tea coffee' made with local tea (用当地的茶做“茶咖”)." },
    ],
    discussion: { zh: "如果你是小周，你会选择留在大城市还是回老家？为什么？", en: "If you were Xiao Zhou, would you stay in the big city or go back home? Why?" },
    contextEn: "A 县城 (county seat) is the small-town tier of China's urban system; there are about 1,800 of them. High housing costs and long working hours in megacities have led some young people to move back, a trend Chinese media call 返乡 ('returning home'). Supporters point to quality of life and family; sceptics point to fewer jobs and lower pay." + SAMPLE_NOTE,
  },
  {
    id: "huangshan-snow",
    topic: "travel_culture",
    outletType: "international",
    title: "坐高铁去黄山看雪的人越来越多",
    b1: "冬天的黄山很美，山上常常有雪和云海。以前，从上海去黄山要坐五六个小时的汽车，很多人觉得太累了。现在有了高铁，两个多小时就能到。所以，越来越多的年轻人周五下班以后坐高铁去黄山，周日晚上再回来。不过，冬天山上很冷，路也很滑。景区提醒游客：一定要穿厚衣服和防滑的鞋，还要提前在网上买票，因为周末的人特别多。从山上下来以后，很多游客还会去附近的古镇走一走，吃一碗当地的臭鳜鱼。一位游客说：“虽然很累，但是看到雪景和日出，一切都值了。”当地人说，游客多了，大家的收入也增加了。",
    b2: "每到冬天，黄山的雪景和云海总能吸引大批游客。不过，过去从上海去黄山，要坐五六个小时的长途汽车，路上颠簸，不少人因此打消了念头。随着高铁开通，这段路程缩短到了两个多小时，“周末去黄山看雪”一下子变得可行了。越来越多在上海、杭州工作的年轻人选择周五下班后直接上车，在山脚的古镇住一晚，第二天凌晨上山看日出，周日晚上再赶回城市。当地的民宿老板说，现在周末的房间常常提前一个月就被订满了。一位从杭州来的游客说：“凌晨四点起床爬山确实辛苦，可是看到太阳从云海里升起来的那一刻，一切都值了。”游客增多也带动了山下古镇的餐馆和民宿，当地人的收入明显增加。然而，冬季登山也有风险：山上气温可能降到零下十度，台阶结冰后非常滑。景区多次提醒游客，务必穿上保暖衣物和防滑鞋，提前在网上预约门票，并留意天气预报，遇到大雪封山时不要冒险。对当地来说，如何在吸引游客的同时保证安全、保护环境，也是一个新的课题。",
    vocabB1: [
      { zh: "云海", pinyin: "yúnhǎi", en: "sea of clouds" },
      { zh: "高铁", pinyin: "gāotiě", en: "high-speed rail" },
      { zh: "滑", pinyin: "huá", en: "slippery" },
      { zh: "景区", pinyin: "jǐngqū", en: "scenic area" },
      { zh: "提前", pinyin: "tíqián", en: "in advance" },
    ],
    vocabB2Extra: [
      { zh: "打消念头", pinyin: "dǎxiāo niàntou", en: "to give up an idea" },
      { zh: "民宿", pinyin: "mínsù", en: "family-run guesthouse" },
      { zh: "务必", pinyin: "wùbì", en: "be sure to" },
      { zh: "封山", pinyin: "fēng shān", en: "to close a mountain to visitors" },
    ],
    questions: [
      { q: "有了高铁以后，从上海到黄山要多长时间？", options: ["五六个小时", "半个小时", "两个多小时", "一整天"], answer: 2, why: "The train cut the trip to just over two hours (两个多小时就能到); five or six hours was the old bus." },
      { q: "很多年轻人什么时候去黄山？", options: ["周五下班以后，周末去", "每年暑假", "只在春节", "每天早上"], answer: 0, why: "They leave on Friday after work and come back Sunday night (周五下班以后…周日晚上再回来)." },
      { q: "景区提醒游客做什么？", options: ["不要拍照", "只能坐汽车上山", "晚上再上山", "穿厚衣服和防滑鞋，提前网上买票"], answer: 3, why: "The warning is warm clothes, non-slip shoes and booking tickets online in advance (提前在网上买票)." },
    ],
    discussion: { zh: "你喜欢什么样的旅行？说说你最难忘的一次周末旅行。", en: "What kind of trips do you like? Tell me about your most memorable weekend trip." },
    contextEn: "Huangshan (Yellow Mountain) in southern Anhui is one of China's most famous mountains and a UNESCO World Heritage site, known for granite peaks, twisted pines and seas of cloud. China's high-speed rail network, the world's largest, has made weekend trips between cities routine. 民宿 are small family-run guesthouses." + SAMPLE_NOTE,
  },
];

function toGraded(s: SampleStory, level: "B1" | "B2"): GradedVersion {
  return {
    level,
    title: s.title,
    body: level === "B1" ? s.b1 : s.b2,
    keyVocab: level === "B1" ? s.vocabB1 : [...s.vocabB1.slice(0, 3), ...s.vocabB2Extra],
    questions: s.questions,
    discussionPrompt: s.discussion,
    contextEn: s.contextEn,
  };
}

/** Build a NewsItem from a sample for a given news day (YYYY-MM-DD). */
export function sampleToNewsItem(s: SampleStory, date: string): NewsItem {
  return {
    id: `${date}-sample-${s.id}`,
    source: "Primer 示例",
    outletType: s.outletType,
    // Not a real article: the UI hides "Read the original" for sample ids.
    url: `https://example.com/primer-sample/${date}/${s.id}`,
    title: s.title,
    publishedAt: `${date}T08:00:00.000Z`,
    topic: s.topic,
    originalExcerpt: capExcerpt(s.b1),
    graded: [toGraded(s, "B1"), toGraded(s, "B2")],
  };
}

/** Day number since the epoch, so the rotation changes every day and is deterministic. */
function dayIndex(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
}

/**
 * Three samples for a day, rotating through the six with distinct topics where
 * possible, so mock mode still looks like a balanced, changing desk.
 */
export function samplesForDate(date: string, n = 3): NewsItem[] {
  const start = ((dayIndex(date) % SAMPLE_STORIES.length) + SAMPLE_STORIES.length) % SAMPLE_STORIES.length;
  const ordered = [...SAMPLE_STORIES.slice(start), ...SAMPLE_STORIES.slice(0, start)];
  const picked: SampleStory[] = [];
  for (const s of ordered) if (picked.length < n && !picked.some((p) => p.topic === s.topic)) picked.push(s);
  for (const s of ordered) if (picked.length < n && !picked.includes(s)) picked.push(s);
  return picked.map((s) => sampleToNewsItem(s, date));
}
