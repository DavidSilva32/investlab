// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssetClassLearningLesson } from "@/app/(private)/learn/_components/asset-class-learning-lesson";
import { assetClassLearningContent } from "@/lib/asset-class-learning";

vi.mock("next/image", () => ({
  default: ({ alt, src }: { alt: string; src: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={alt} src={src} />
  ),
}));

afterEach(cleanup);

describe("AssetClassLearningLesson", () => {
  it("keeps real estate examples available alongside the comparison", () => {
    render(
      <AssetClassLearningLesson
        selectedClass="fiis"
        lessonIndex={1}
        lesson={assetClassLearningContent.fiis.courseLessons[1]}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Explore exemplos de imóveis" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("group", { name: "Escolha um exemplo de imóvel" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Shoppings" })).toBeTruthy();
    expect(screen.getByText("Como isso entra no fundo")).toBeTruthy();
  });

  it("shows vacancy as occupied and empty spaces with physical and financial context", () => {
    render(
      <AssetClassLearningLesson
        selectedClass="fiis"
        lessonIndex={2}
        lesson={assetClassLearningContent.fiis.courseLessons[2]}
      />,
    );

    expect(
      screen.getByRole("region", {
        name: "Exemplo de vacância física em 10 salas de mesma área",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("img", {
        name: /Dez salas de mesma área: oito ocupadas e duas vazias/,
      }),
    ).toBeTruthy();
    expect(
      screen.getByText(/2 de 10 vazias representam 20% da área/),
    ).toBeTruthy();
    expect(screen.getByText("Vacância financeira")).toBeTruthy();
    expect(screen.getByText("40% do aluguel possível")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Ocupação" })).toBeNull();

    const { question } = assetClassLearningContent.fiis.courseLessons[2];
    expect(question.options[question.correctOptionIndex].text).toBe(
      "30% da área e 50% do aluguel.",
    );
    expect(
      question.options.find(
        ({ text }) => text === "30% da área e 30% do aluguel.",
      )?.explanation,
    ).toContain("metade do aluguel");
  });

  it.each([
    ["fiis", "Fundos imobiliários (FIIs)", "Objetivo e estratégia"],
    ["fixed_income", "Renda fixa", "Emissor e crédito"],
    ["brazilian_equities", "Ações e BDRs", "Indicadores e contexto"],
    ["international_etfs", "ETFs internacionais", "Índice e carteira"],
  ] as const)(
    "provides a compact, class-specific analysis roadmap for %s",
    (selectedClass, className, representativeStep) => {
      render(
        <AssetClassLearningLesson
          selectedClass={selectedClass}
          lessonIndex={3}
          lesson={assetClassLearningContent[selectedClass].courseLessons[3]}
        />,
      );

      const roadmap = screen.getByRole("region", {
        name: `Roteiro de análise: ${className}`,
      });
      expect(roadmap).toBeTruthy();
      expect(screen.getByText(representativeStep)).toBeTruthy();
      expect(within(roadmap).getAllByRole("listitem")).toHaveLength(4);
    },
  );

  it("keeps the FII historical DY caveat in its analysis roadmap", () => {
    render(
      <AssetClassLearningLesson
        selectedClass="fiis"
        lessonIndex={3}
        lesson={assetClassLearningContent.fiis.courseLessons[3]}
      />,
    );

    expect(
      screen.getByLabelText("Roteiro de análise: Fundos imobiliários (FIIs)"),
    ).toBeTruthy();
    expect(screen.getByText("Rendimento passado (DY)")).toBeTruthy();
    expect(screen.getByText("8%")).toBeTruthy();
    expect(screen.getByText("10%")).toBeTruthy();
    expect(
      screen.getByText(/o próximo rendimento pode ser diferente/),
    ).toBeTruthy();
  });

  it("separates rent from a one-off sale and makes the learner apply it to new amounts", () => {
    const lesson = assetClassLearningContent.fiis.courseLessons[3];
    render(
      <AssetClassLearningLesson
        selectedClass="fiis"
        lessonIndex={3}
        lesson={lesson}
      />,
    );
    const example = within(
      screen.getByRole("region", {
        name: "Dois meses de rendimentos de um FII fictício",
      }),
    );
    expect(example.getByText("Abril")).toBeTruthy();
    expect(example.getByText("Maio")).toBeTruthy();
    expect(example.getByText(/R\$ 1,10 por cota/).textContent).toContain(
      "R$ 0,40 do lucro da venda",
    );
    expect(
      example.getByText(/nem o valor dos aluguéis/i).textContent,
    ).toContain("próximo mês");

    const { question } = lesson;
    expect(question.options[question.correctOptionIndex].text).toBe("R$ 0,50");
    expect(
      question.options.find(({ text }) => text === "R$ 0,65")?.explanation,
    ).toContain("só a parte dos aluguéis");
  });

  it("keeps the remaining FII lessons focused without duplicate visual panels", () => {
    const lesson = assetClassLearningContent.fiis.courseLessons[0];
    render(
      <AssetClassLearningLesson
        selectedClass="fiis"
        lessonIndex={0}
        lesson={lesson}
      />,
    );

    expect(screen.queryByLabelText("Exemplo de vacância física")).toBeNull();
    expect(
      screen.queryByLabelText("Como funciona a participação em um fundo"),
    ).toBeNull();
  });

  it("teaches profit using different amounts from cash", () => {
    const lesson =
      assetClassLearningContent.brazilian_equities.courseLessons[1];
    const correct = lesson.question.options[lesson.question.correctOptionIndex];
    expect(correct.text).toBe("R$ 250");
    expect(lesson.question.question).toContain(
      "R$ 150 restantes no mês seguinte, no prazo combinado",
    );
    expect(correct.explanation).toContain("Os R$ 150 ainda estão a receber");
    expect(correct.explanation).toContain("sobram R$ 100 no caixa");
    expect(lesson.examples?.[0].description).toContain("não é uma nova venda");
    expect(
      lesson.question.options.find((choice) => choice.text === "R$ 100")
        ?.explanation,
    ).toContain("entrou menos o que saiu do caixa");
  });

  it("compares two exchange-rate conversions in the ETF lesson", () => {
    const lesson =
      assetClassLearningContent.international_etfs.courseLessons[2];
    render(
      <AssetClassLearningLesson
        selectedClass="international_etfs"
        lessonIndex={2}
        lesson={lesson}
      />,
    );
    const scene = screen.getByRole("region", {
      name: "Exemplo: de dólares para reais",
    });
    expect(within(scene).getByText("US$ 100 × R$ 5,00")).toBeTruthy();
    expect(within(scene).getByText("US$ 110 × R$ 4,50")).toBeTruthy();
    expect(within(scene).getByText("R$ 500")).toBeTruthy();
    expect(within(scene).getByText("R$ 495")).toBeTruthy();
    expect(
      lesson.question.options[lesson.question.correctOptionIndex].text,
    ).toBe("R$ 480");
  });

  it("connects the second FII lesson to the question with two different sources", () => {
    const lesson = assetClassLearningContent.fiis.courseLessons[1];
    render(
      <AssetClassLearningLesson
        selectedClass="fiis"
        lessonIndex={1}
        lesson={lesson}
      />,
    );
    const sources = screen.getByRole("region", {
      name: "Duas formas de receber",
    });
    expect(within(sources).getByText("O fundo recebe aluguel")).toBeTruthy();
    expect(
      within(sources).getByText("O fundo recebe esse pagamento"),
    ).toBeTruthy();
    expect(lesson.question.question).toContain("Quando um galpão fica vazio");
    expect(
      lesson.question.options[lesson.question.correctOptionIndex].text,
    ).toBe("O que recebe aluguel do galpão.");
  });

  it("shows visual examples for each asset class", () => {
    const examples = [
      ["fixed_income", 0, "CDB", "LCI e LCA", "A ‘caixinha’ do aplicativo"],
      ["brazilian_equities", 1, "Uma padaria", "Demanda recorrente"],
      ["international_etfs", 1, "Mercado amplo", "Setor ou renda fixa"],
      ["fiis", 1, "Fundos de fundos"],
    ] as const;

    for (const [selectedClass, lessonIndex, ...titles] of examples) {
      const lesson =
        assetClassLearningContent[selectedClass].courseLessons[lessonIndex];
      const { unmount } = render(
        <AssetClassLearningLesson
          selectedClass={selectedClass}
          lessonIndex={lessonIndex}
          lesson={lesson}
        />,
      );

      const section = screen.getByRole("region", {
        name: `Exemplos: ${
          {
            fiis: "Fundos imobiliários (FIIs)",
            fixed_income: "Renda fixa",
            brazilian_equities: "Ações e BDRs",
            international_etfs: "ETFs internacionais",
          }[selectedClass]
        }`,
      });
      expect(
        within(section).getByRole("heading", {
          name: "Na prática",
        }),
      ).toBeTruthy();
      for (const title of titles) {
        expect(
          within(section).getByRole("heading", { name: title }),
        ).toBeTruthy();
      }
      unmount();
    }
  });

  it("uses a connected, product-focused visual for fixed-income offer terms", () => {
    render(
      <AssetClassLearningLesson
        selectedClass="fixed_income"
        lessonIndex={1}
        lesson={assetClassLearningContent.fixed_income.courseLessons[1]}
      />,
    );

    const examples = screen.getByRole("region", {
      name: "Exemplos: Renda fixa",
    });
    expect(
      within(examples).getByRole("heading", {
        name: "Três pontos para conferir na oferta",
      }),
    ).toBeTruthy();
    const list = within(examples).getByRole("list");
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(list.className).toContain("sm:grid-cols-3");
    for (const item of items.slice(0, 2)) {
      const icons = item.querySelectorAll("svg");
      expect(icons).toHaveLength(2);
      expect(icons[1].getAttribute("class")).toContain("sm:absolute");
    }
    expect(
      within(examples).getByText(/conta para pagar no dia 20/),
    ).toBeTruthy();
    expect(within(examples).getByText(/pode pedir no dia 18/)).toBeTruthy();
    expect(within(examples).getByText(/dinheiro cai no dia 19/)).toBeTruthy();
    expect(examples.querySelectorAll("svg")).toHaveLength(6);
    expect(
      items.map((item) => item.textContent?.match(/dia (\d+)/)?.[1]),
    ).toEqual(["18", "19", "20"]);
    expect(screen.queryByText("Separe três datas")).toBeNull();
  });

  it("uses a package icon when a visual example has no specific icon", () => {
    const lesson = assetClassLearningContent.fiis.courseLessons[1];
    const examples = lesson.examples?.map((example, index) =>
      index === 2 ? { ...example, icon: undefined } : example,
    );

    render(
      <AssetClassLearningLesson
        selectedClass="fiis"
        lessonIndex={1}
        lesson={{ ...lesson, examples }}
      />,
    );

    const section = screen.getByRole("region", {
      name: "Exemplos: Fundos imobiliários (FIIs)",
    });
    expect(
      within(section).getByRole("heading", { name: "Na prática" }),
    ).toBeTruthy();
    expect(within(section).getAllByRole("listitem")).toHaveLength(
      examples?.slice(2).length ?? 0,
    );
    const firstExample = within(section).getByRole("heading", {
      name: "Fundos de fundos",
    });
    expect(
      firstExample.closest("li")?.querySelector("svg.lucide-package-open"),
    ).toBeTruthy();
  });

  it("does not add unrelated FII diagrams to another class", () => {
    const lesson =
      assetClassLearningContent.brazilian_equities.courseLessons[0];
    render(
      <AssetClassLearningLesson
        selectedClass="brazilian_equities"
        lessonIndex={0}
        lesson={lesson}
      />,
    );

    expect(screen.queryByLabelText("Exemplo de vacância física")).toBeNull();
  });

  it.each([
    [
      "fixed_income",
      2,
      "Emissor e proteções também importam",
      "Emissor",
      "Proteções",
      "Crédito",
      "Capacidade de pagamento",
    ],
    [
      "fixed_income",
      3,
      "Compare as condições lado a lado",
      "Remuneração",
      "Prazo",
      "Liquidez",
      "Condições de resgate",
    ],
    [
      "brazilian_equities",
      1,
      "Veja os três números da padaria",
      "Receita",
      "Lucro",
      "Caixa",
      "R$ 800 − R$ 700 = R$ 100",
    ],
    [
      "brazilian_equities",
      2,
      "Veja de onde vem o P/L",
      "Preço",
      "Lucro por ação",
      "P/L",
      "R$ 20 ÷ R$ 2 = 10. O preço equivale a 10 vezes o lucro daquele período.",
    ],
    [
      "brazilian_equities",
      3,
      "Preço observado e estimativa são diferentes",
      "Preço de mercado",
      "Método",
      "Estimativa",
      "Não é garantia",
    ],
    [
      "international_etfs",
      1,
      "Entenda a referência e a composição",
      "Índice",
      "Regras",
      "Ativos",
      "O que existe no fundo",
    ],
    [
      "international_etfs",
      3,
      "Duas cestas, riscos diferentes",
      "Cesta A",
      "Cesta B",
      "O que muda?",
      "A cesta B depende menos de um único setor. Se a bolsa cair de forma generalizada, as duas podem perder valor.",
    ],
  ] as const)(
    "shows the visual for %s lesson %i using that lesson's concepts",
    (
      selectedClass,
      lessonIndex,
      title,
      firstLabel,
      secondLabel,
      thirdLabel,
      thirdDetail,
    ) => {
      render(
        <AssetClassLearningLesson
          selectedClass={selectedClass}
          lessonIndex={lessonIndex}
          lesson={
            assetClassLearningContent[selectedClass].courseLessons[lessonIndex]
          }
        />,
      );

      const visual = screen.getByRole("region", { name: title });
      expect(visual).toBeTruthy();
      expect(
        within(visual).getByRole("group", {
          name: "Etapas para explorar este conceito",
        }),
      ).toBeTruthy();
      expect(
        within(visual).getByRole("button", { name: firstLabel }),
      ).toBeTruthy();
      expect(
        within(visual).getByRole("button", { name: secondLabel }),
      ).toBeTruthy();
      const thirdStep = within(visual).getByRole("button", {
        name: thirdLabel,
      });
      fireEvent.click(thirdStep);
      expect(thirdStep.getAttribute("aria-pressed")).toBe("true");
      expect(within(visual).getByText(thirdDetail)).toBeTruthy();
      expect(screen.getByText("Toque para explorar")).toBeTruthy();
    },
  );

  it("opens a different lesson at its first visual step", () => {
    const selectedClass = "brazilian_equities";
    const lessons = assetClassLearningContent[selectedClass].courseLessons;
    const { rerender } = render(
      <AssetClassLearningLesson
        selectedClass={selectedClass}
        lessonIndex={1}
        lesson={lessons[1]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Caixa" }));
    rerender(
      <AssetClassLearningLesson
        selectedClass={selectedClass}
        lessonIndex={2}
        lesson={lessons[2]}
      />,
    );
    expect(
      screen
        .getByRole("button", { name: "Preço" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByText("A ação custa R$ 20.")).toBeTruthy();
  });

  it("uses new prices and earnings to practice P/L without teaching a payback period", () => {
    const lesson =
      assetClassLearningContent.brazilian_equities.courseLessons[2];
    const { question } = lesson;

    expect(lesson.content).toContain("Não diz quando você recuperaria");
    expect(lesson.content).toContain("Se a empresa não teve lucro");
    expect(question.options[question.correctOptionIndex].text).toBe("12 vezes");
    expect(
      question.options.find(({ text }) => text === "33 vezes")?.explanation,
    ).toContain("use a divisão");
  });
});
