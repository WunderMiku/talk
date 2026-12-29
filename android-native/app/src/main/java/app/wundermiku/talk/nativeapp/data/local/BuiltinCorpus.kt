package app.wundermiku.talk.nativeapp.data.local

import app.wundermiku.talk.nativeapp.data.model.ExampleItem
import app.wundermiku.talk.nativeapp.data.model.OriginInfo
import app.wundermiku.talk.nativeapp.data.model.OriginStage
import app.wundermiku.talk.nativeapp.data.model.PosGroup
import app.wundermiku.talk.nativeapp.data.model.RelationItem
import app.wundermiku.talk.nativeapp.data.model.SenseItem
import app.wundermiku.talk.nativeapp.data.model.WordEntry
import app.wundermiku.talk.nativeapp.data.model.WordFamilyItem

object BuiltinCorpus {
    val entries: List<WordEntry> = listOf(
        WordEntry(
            word = "serendipity",
            kind = "word",
            phonetic = "/ˌser.ənˈdɪp.ə.ti/",
            pos = "n.",
            level = "C2",
            register = "literary",
            short = "The happy accident of finding something you weren't looking for.",
            translation = "意外发现美好事物的运气；机缘巧合",
            note = "1754 年，霍勒斯·沃波尔借斯里兰卡的旧称创造了这个词，专指“意外撞见的美好”。",
            posGroups = listOf(
                PosGroup(
                    pos = "n.",
                    senses = listOf(
                        SenseItem(
                            en = "The occurrence of events by chance in a happy or beneficial way.",
                            zh = "偶然发生并带来美好结果的事；机缘巧合。",
                            tag = "核心义",
                            tagEn = "core",
                            example = ExampleItem(
                                en = "Finding that quiet bookshop down a side street was pure serendipity.",
                                zh = "在小巷里偶遇那家安静的书店纯属机缘巧合。"
                            )
                        ),
                        SenseItem(
                            en = "The faculty of making fortunate discoveries by accident.",
                            zh = "善于在偶然中发现珍贵事物的能力。",
                            tag = "正式",
                            tagEn = "formal",
                            example = ExampleItem(
                                en = "Great labs leave room for serendipity alongside careful schedules.",
                                zh = "出色的实验室在严谨日程之外，也会为意外发现留出空间。"
                            )
                        )
                    )
                )
            ),
            family = listOf(
                WordFamilyItem("serendipitous", "adj.", "偶然的，却带来好运的"),
                WordFamilyItem("serendipitously", "adv.", "机缘巧合地")
            ),
            synonyms = listOf(
                RelationItem("chance", "不期而遇的偶然"),
                RelationItem("fortune", "好运与福气"),
                RelationItem("fluke", "意外的走运")
            ),
            antonyms = listOf(
                RelationItem("misfortune", "不幸"),
                RelationItem("design", "刻意筹划")
            ),
            examples = listOf(
                ExampleItem("A fortunate stroke of serendipity brought the two old friends together.", "一次幸运的巧合让两位老朋友重逢。"),
                ExampleItem("Many scientific breakthroughs are born of serendipity rather than planning.", "许多科学突破源于机缘巧合，而非周密计划。")
            ),
            collocations = listOf("pure serendipity", "a moment of serendipity", "by serendipity"),
            memory = "想想童话《塞伦迪普三王子》：主人公一路都在发现从未出发去寻找的宝藏。",
            origin = OriginInfo(
                root = "Serendip（斯里兰卡旧称）+ -ity",
                original = "最初指“善于在偶然中发现珍宝的能力”。",
                story = "1754 年，Horace Walpole 在信中造出此词。",
                stages = listOf(
                    OriginStage("1754", "被造出来", "Walpole 用它形容意外发现美好事物的天赋。"),
                    OriginStage("19 世纪", "进入文学", "成为随笔与小说中描写巧合的雅词。"),
                    OriginStage("今天", "日常化", "泛指一切计划之外的好结果。")
                )
            ),
            source = "builtin"
        ),
        WordEntry(
            word = "resilient",
            kind = "word",
            phonetic = "/rɪˈzɪl.jənt/",
            pos = "adj.",
            level = "C1",
            register = "neutral",
            short = "Able to recover quickly from difficulty or adapt to change.",
            translation = "有韧性的；能迅速恢复的",
            note = "既可形容人的心理抗压能力，也常用来形容材料弹性或城市、系统的抗风险能力。",
            posGroups = listOf(
                PosGroup(
                    pos = "adj.",
                    senses = listOf(
                        SenseItem(
                            en = "Able to withstand or recover quickly from difficult conditions.",
                            zh = "在困境中能迅速恢复或适应的。",
                            tag = "核心义",
                            tagEn = "core",
                            example = ExampleItem("Coastal communities are building more resilient infrastructure.", "沿海社区正在建设更具韧性的基础设施。")
                        ),
                        SenseItem(
                            en = "Able to recoil or spring back into shape after bending.",
                            zh = "有弹性的；受压后能回弹的。",
                            tag = "本义",
                            tagEn = "literal",
                            example = ExampleItem("This resilient foam regains its shape almost instantly.", "这种高弹海绵几乎能瞬间恢复原状。")
                        )
                    )
                )
            ),
            family = listOf(
                WordFamilyItem("resilience", "n.", "韧性；恢复力"),
                WordFamilyItem("resiliently", "adv.", "坚韧地")
            ),
            synonyms = listOf(
                RelationItem("adaptable", "善于适应变化的"),
                RelationItem("buoyant", "轻快乐观且耐挫的")
            ),
            antonyms = listOf(
                RelationItem("fragile", "脆弱易碎的"),
                RelationItem("brittle", "易折断的")
            ),
            examples = listOf(
                ExampleItem("Children are often far more resilient than adults expect.", "孩子往往比大人想象中更有韧性。")
            ),
            collocations = listOf("resilient economy", "remarkably resilient", "resilient spirit"),
            memory = "re-（重新）+ salire（跳）：跌倒后立刻弹回来。",
            origin = OriginInfo(
                root = "拉丁语 resilire（跳回、反弹）",
                original = "物体受冲击后弹回原位。",
                story = "从物理弹性隐喻扩展到心理学、生态学与社会韧性。",
                stages = listOf(
                    OriginStage("17 世纪", "物理本义", "指材料弯曲后弹回原状。"),
                    OriginStage("今天", "心理与系统", "广泛用于形容人与组织的恢复力。")
                )
            ),
            source = "builtin"
        ),
        WordEntry(
            word = "ephemeral",
            kind = "word",
            phonetic = "/ɪˈfem.ər.əl/",
            pos = "adj.",
            level = "C2",
            register = "literary",
            short = "Lasting for a very short time.",
            translation = "转瞬即逝的；短暂的",
            note = "自带诗意与轻微怅惘，常用来形容晨露、樱花、流行风尚或转瞬即逝的灵感。",
            posGroups = listOf(
                PosGroup(
                    pos = "adj.",
                    senses = listOf(
                        SenseItem(
                            en = "Lasting for a very short time; fleeting.",
                            zh = "持续时间极短的；转瞬即逝的。",
                            tag = "核心义",
                            tagEn = "core",
                            example = ExampleItem("Spring blossoms are breathtaking precisely because they are ephemeral.", "春花如此动人，恰恰因为转瞬即逝。")
                        )
                    )
                )
            ),
            family = listOf(WordFamilyItem("ephemerality", "n.", "短暂性；瞬息性")),
            synonyms = listOf(RelationItem("fleeting", "飞逝的"), RelationItem("transient", "暂时的")),
            antonyms = listOf(RelationItem("enduring", "持久的"), RelationItem("eternal", "永恒的")),
            examples = listOf(ExampleItem("Fame in the digital age can be surprisingly ephemeral.", "数字时代的声名往往短暂得令人意外。")),
            collocations = listOf("ephemeral beauty", "ephemeral fame", "ephemeral moment"),
            source = "builtin"
        ),
        WordEntry(
            word = "luminous",
            kind = "word",
            phonetic = "/ˈluː.mɪ.nəs/",
            pos = "adj.",
            level = "C1",
            register = "literary",
            short = "Full of or shedding steady, soft light.",
            translation = "发光的；明亮而柔和的",
            note = "比 bright 更柔和清透，也可赞美文字或思想“澄澈透亮”。",
            posGroups = listOf(
                PosGroup(
                    pos = "adj.",
                    senses = listOf(
                        SenseItem(
                            en = "Giving off light; bright or shining softly, especially in the dark.",
                            zh = "散发柔光的；澄澈明亮的。",
                            tag = "核心义",
                            tagEn = "core",
                            example = ExampleItem("A luminous moon hung low above the quiet harbor.", "一轮清亮的月亮低悬在静谧的港湾上方。")
                        )
                    )
                )
            ),
            synonyms = listOf(RelationItem("radiant", "光芒四射的"), RelationItem("incandescent", "炽亮的")),
            antonyms = listOf(RelationItem("dim", "昏暗的"), RelationItem("opaque", "晦涩不透光的")),
            examples = listOf(ExampleItem("She wrote with luminous clarity about ordinary life.", "她以澄澈明净的笔触书写平凡生活。")),
            collocations = listOf("luminous prose", "luminous glow", "luminous eyes"),
            source = "builtin"
        ),
        WordEntry(
            word = "take off",
            kind = "chunk",
            phonetic = "/teɪk ɒf/",
            pos = "phr.",
            level = "B1",
            register = "neutral",
            short = "Leave the ground, remove clothing, or suddenly become successful.",
            translation = "起飞；脱下；突然走红",
            note = "最核心的动词短语之一：抓住「脱离原位置 / 迅速拉起」这个画面，就能贯通所有义项。",
            posGroups = listOf(
                PosGroup(
                    pos = "phr.",
                    senses = listOf(
                        SenseItem(
                            en = "To suddenly become successful or popular.",
                            zh = "迅速发展；突然走红。",
                            tag = "常用",
                            tagEn = "common",
                            example = ExampleItem("The small coffee roastery really took off after that review.", "那篇评测之后，这家小咖啡烘焙店一下子火了起来。")
                        ),
                        SenseItem(
                            en = "To leave the ground and begin to fly.",
                            zh = "（飞机等）起飞。",
                            tag = "本义",
                            tagEn = "literal",
                            example = ExampleItem("Our flight took off ten minutes ahead of schedule.", "我们的航班提前十分钟起飞了。")
                        )
                    )
                )
            ),
            examples = listOf(ExampleItem("Sales of the paperback took off in autumn.", "平装版在秋季销量骤增。")),
            collocations = listOf("take off rapidly", "take off a jacket", "take a day off"),
            source = "builtin"
        ),
        WordEntry(
            word = "by and large",
            kind = "chunk",
            phonetic = "/ˌbaɪ ən ˈlɑːdʒ/",
            pos = "phr.",
            level = "B2",
            register = "neutral",
            short = "On the whole; everything considered.",
            translation = "总的来说；大体上",
            note = "原是航海术语，指船顺风或迎风大角度航行，后来演变为「总体而言」。",
            posGroups = listOf(
                PosGroup(
                    pos = "phr.",
                    senses = listOf(
                        SenseItem(
                            en = "Considering everything; generally speaking.",
                            zh = "从整体来看；大体上。",
                            tag = "核心义",
                            tagEn = "core",
                            example = ExampleItem("By and large, the migration went far more smoothly than expected.", "总体而言，这次迁移比预期顺利得多。")
                        )
                    )
                )
            ),
            examples = listOf(ExampleItem("By and large, readers welcomed the cleaner layout.", "总的来说，读者很喜欢更清爽的排版。")),
            collocations = listOf("by and large true", "by and large successful"),
            source = "builtin"
        )
    )

    val sampleEssayTitle = "The Quiet Architecture of Careful Reading"
    val sampleEssayBody = """
        Slow reading is not about moving clumsily across a page. It is the deliberate habit of noticing how a sentence breathes, where a metaphor turns, and why a writer chose one luminous adjective instead of three ordinary ones.

        In an age built for frictionless scrolling, attention becomes remarkably resilient the moment we give it a clear frame. When you pause on a phrase like take off or by and large, you are no longer translating word by word—you are observing how English moves in context.

        By and large, the most enduring vocabulary grows from genuine curiosity. A single fortunate moment of serendipity inside an article stays in memory far longer than any isolated list of definitions.
    """.trimIndent()
}
