import { describe, expect, it } from "vitest";
import {
  assetClassLearningContent,
  assetClassLearningCourseVersion,
  calculateLearningAssessmentScore,
  getLearningClassHref,
  hasAllLearningAnswers,
  learningAssessmentPassScore,
  resolveLearningClassId,
  shuffleLearningOptions,
} from "@/lib/asset-class-learning";
import {
  strategyAssetClasses,
  type StrategyAssetClassId,
} from "@/lib/strategy-allocation";

describe("asset class learning links", () => {
  const officialClassIds = strategyAssetClasses.map(({ id }) => id);

  it("versions the expanded exam separately from the earlier five-question quiz", () => {
    expect(assetClassLearningCourseVersion).toBe(2);
  });

  it("builds direct links with a stable class query and content anchor", () => {
    expect(getLearningClassHref("fiis")).toBe(
      "/aprender?class=fiis#class-content",
    );
    expect(getLearningClassHref("brazilian_equities")).toBe(
      "/aprender?class=brazilian_equities#class-content",
    );
  });

  it("keeps structured short lessons, comprehension checks, assessment, sources, and media for each class", () => {
    expect(Object.keys(assetClassLearningContent).sort()).toEqual(
      officialClassIds.sort(),
    );

    for (const { id } of strategyAssetClasses) {
      const content = assetClassLearningContent[id];

      expect(content.availability).toBe("available");
      expect(content.imageSrc).toMatch(/^\/images\/asset-classes\/.+\.webp$/);
      expect(content.thumbnailSrc).toBe(content.imageSrc);
      expect(content.videoSrc).toBe(`/videos/${id}.mp4`);
      expect(content.courseLessons.length).toBeGreaterThanOrEqual(3);
      expect(
        content.courseLessons.every(
          (lesson) =>
            lesson.title.length > 0 &&
            lesson.content.length > 0 &&
            lesson.question.options.length === 4,
        ),
      ).toBe(true);
      expect(content.assessment).toHaveLength(10);
      expect(
        content.assessment.every(
          (question) =>
            question.question.length > 0 && question.options.length === 4,
        ),
      ).toBe(true);
      for (const question of [
        ...content.courseLessons.map((lesson) => lesson.question),
        ...content.assessment,
      ]) {
        expect(question.correctOptionIndex).toBeGreaterThanOrEqual(0);
        expect(question.correctOptionIndex).toBeLessThan(
          question.options.length,
        );
        expect(
          question.options.every((option) => option.explanation.length > 0),
        ).toBe(true);
      }
      expect(
        content.courseLessons.every(
          (lesson) =>
            !lesson.visuals ||
            lesson.visuals.every(
              (visual) => visual.title && visual.description && visual.imageSrc,
            ),
        ),
      ).toBe(true);
      expect(
        content.courseLessons.some((lesson) => lesson.visuals?.length),
      ).toBe(id === "fiis");
      expect(content.sources.length).toBeGreaterThan(0);
      expect(
        content.sources.every((source) => source.href.startsWith("https://")),
      ).toBe(true);
    }

    expect(
      new Set(
        strategyAssetClasses.map(
          ({ id }) => assetClassLearningContent[id].imageSrc,
        ),
      ).size,
    ).toBe(strategyAssetClasses.length);
  });

  it("uses ten final-exam scenarios to practice class-specific analysis steps", () => {
    const appliedPrompts: Record<StrategyAssetClassId, RegExp[]> = {
      fiis: [
        /compra CRIs/,
        /mesma empresa/,
        /vacância física/,
        /contrato de aluguel/,
        /valor patrimonial/,
        /shoppings e galpões/,
        /60% da receita/,
        /por cota por mês/,
        /regiões e inquilinos/,
        /patrimônio total/,
      ],
      brazilian_equities: [
        /comprou ações/,
        /vendeu mais, mas lucrou menos/,
        /P\/L diferentes/,
        /lucro anual subiu/,
        /preço teto/,
        /clientes compram toda semana/,
        /empresa teve lucro/,
        /ordinárias e preferenciais/,
        /um BDR/,
        /caiu em um dia/,
      ],
      international_etfs: [
        /nomes parecidos/,
        /dólar passa/,
        /negociado em reais/,
        /cinco delas somam/,
        /vários setores/,
        /para que serve esse índice/i,
        /mesmas/,
        /taxas diferentes/,
        /dólar subiu/,
        /empresas de tecnologia/,
      ],
      fixed_income: [
        /antes do vencimento/,
        /taxa maior/,
        /vendê-lo por R\$ 920/,
        /caixinha/,
        /menciona uma garantia/,
        /compra um CDB/,
        /LCI e LCA/,
        /100% do CDI/,
        /oferece debêntures/,
        /dia 15 às 9h/,
      ],
    };

    for (const { id } of strategyAssetClasses) {
      const prompts = assetClassLearningContent[id].assessment.map(
        ({ question }) => question,
      );
      expect(prompts).toHaveLength(10);
      expect(new Set(prompts).size).toBe(10);
      for (const [index, topic] of appliedPrompts[id].entries()) {
        expect(prompts[index]).toMatch(topic);
      }
    }
  });

  it("teaches accessible, class-specific product concepts with practical examples", () => {
    expect(
      assetClassLearningContent.fixed_income.courseLessons[0].examples?.map(
        ({ title }) => title,
      ),
    ).toEqual([
      "CDB",
      "LCI e LCA",
      "Tesouro Direto",
      "Debênture",
      "A ‘caixinha’ do aplicativo",
    ]);
    expect(
      assetClassLearningContent.fixed_income.courseLessons[0].examples?.[4]
        .description,
    ).toContain("não um tipo único de investimento");
    expect(
      assetClassLearningContent.fiis.courseLessons[1].examples?.map(
        ({ title }) => title,
      ),
    ).toEqual([
      "Imóveis de renda (tijolo)",
      "Títulos imobiliários (papel)",
      "Fundos de fundos",
      "Desenvolvimento",
      "Híbridos",
    ]);
    expect(
      assetClassLearningContent.brazilian_equities.courseLessons[1].examples?.find(
        (example) => example.title === "Demanda recorrente",
      )?.description,
    ).toContain("não torna a empresa imune");
    expect(
      assetClassLearningContent.international_etfs.courseLessons[1].content,
    ).toContain("ETFs de ações, renda fixa, setores e mercados diferentes");
  });

  it("shuffles every answer once and moves the correct option for a new attempt", () => {
    const options = [
      { text: "A", explanation: "A" },
      { text: "B", explanation: "B" },
      { text: "C", explanation: "C" },
      { text: "D", explanation: "D" },
    ];
    const firstAttempt = shuffleLearningOptions(
      options,
      0,
      () => 0,
      [0, 1, 2, 3],
    );
    const secondAttempt = shuffleLearningOptions(
      options,
      0,
      () => 0,
      firstAttempt.map(({ sourceIndex }) => sourceIndex),
    );

    expect(firstAttempt.map(({ sourceIndex }) => sourceIndex).sort()).toEqual([
      0, 1, 2, 3,
    ]);
    expect(firstAttempt.findIndex(({ isCorrect }) => isCorrect)).not.toBe(0);
    expect(secondAttempt.findIndex(({ isCorrect }) => isCorrect)).not.toBe(
      firstAttempt.findIndex(({ isCorrect }) => isCorrect),
    );
    expect(shuffleLearningOptions(options, 0, () => 0)).toHaveLength(4);
  });

  it("chooses a new slot on retry when a shuffle would keep the answer first", () => {
    const options = ["A", "B", "C", "D"].map((text) => ({
      text,
      explanation: text,
    }));
    const result = shuffleLearningOptions(options, 0, () => 0.99, [0, 1, 2, 3]);
    expect(result.findIndex(({ isCorrect }) => isCorrect)).toBe(3);
    expect(result.map(({ sourceIndex }) => sourceIndex).sort()).toEqual([
      0, 1, 2, 3,
    ]);
  });

  it("does not make the longest or shortest choice a useful exam shortcut", () => {
    for (const course of Object.values(assetClassLearningContent)) {
      expect(course.assessment).toHaveLength(10);
      let longest = 0;
      let shortest = 0;
      for (const item of course.assessment) {
        const correct = item.options[item.correctOptionIndex].text.length;
        const others = item.options
          .filter((_, index) => index !== item.correctOptionIndex)
          .map(({ text }) => text.length);
        if (correct > Math.max(...others)) longest++;
        if (correct < Math.min(...others)) shortest++;
        const all = [correct, ...others];
        expect(Math.max(...all) - Math.min(...all)).toBeLessThanOrEqual(25);
      }
      expect(longest).toBeLessThanOrEqual(3);
      expect(shortest).toBeLessThanOrEqual(3);
    }
  });

  it("scores the final assessment from zero to ten with a seven-point pass mark", () => {
    expect(calculateLearningAssessmentScore(0, 10)).toBe(0);
    expect(calculateLearningAssessmentScore(7, 10)).toBe(7);
    expect(calculateLearningAssessmentScore(15, 10)).toBe(10);
    expect(calculateLearningAssessmentScore(-1, 10)).toBe(0);
    expect(calculateLearningAssessmentScore(0, 5)).toBe(0);
    expect(calculateLearningAssessmentScore(3, 5)).toBe(6);
    expect(calculateLearningAssessmentScore(4, 5)).toBe(8);
    expect(calculateLearningAssessmentScore(5, 5)).toBe(10);
    expect(calculateLearningAssessmentScore(5, 0)).toBe(0);
    expect(learningAssessmentPassScore).toBe(7);
  });

  it("requires an answer for every assessment question before submission", () => {
    expect(hasAllLearningAnswers([0, 2, 1])).toBe(true);
    expect(hasAllLearningAnswers([0, null, 1])).toBe(false);
  });

  it("resolves only a single official class id", () => {
    expect(resolveLearningClassId("international_etfs")).toBe(
      "international_etfs",
    );
    expect(resolveLearningClassId("unknown")).toBeNull();
    expect(resolveLearningClassId(["fiis", "fixed_income"])).toBeNull();
    expect(resolveLearningClassId(undefined)).toBeNull();
    expect(resolveLearningClassId(undefined, "fiis")).toBe("fiis");
    expect(resolveLearningClassId(["unknown"], "fiis")).toBeNull();
  });
});
