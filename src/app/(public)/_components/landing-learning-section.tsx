const lessons = [
  { title: "Quanto sobrou no mês?", file: "quanto-sobrou" },
  {
    title: "Como funciona a reserva de emergência?",
    file: "reserva-emergencia",
  },
];

export function LandingLearningSection() {
  return (
    <section
      aria-labelledby="landing-learning-heading"
      id="aprender"
      className="scroll-mt-20 border-y border-slate-200 bg-slate-50"
    >
      <div className="mx-auto max-w-6xl px-5 py-14 text-slate-950 sm:px-8 sm:py-18">
        <p className="text-sm font-semibold text-teal-800">Aprenda em vídeo</p>
        <h2
          id="landing-learning-heading"
          className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl"
        >
          Comece pelo que importa no dia a dia.
        </h2>
        <div className="mt-7 grid gap-5 sm:grid-cols-2">
          {lessons.map(({ title, file }) => (
            <article
              key={file}
              className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
            >
              <video
                aria-label={title}
                className="block aspect-video w-full bg-[#0c1b2c]"
                controls
                playsInline
                preload="none"
                poster={`/videos/${file}.webp`}
              >
                <source src={`/videos/${file}.mp4`} type="video/mp4" />
                <track
                  kind="captions"
                  src={`/videos/${file}.pt-BR.vtt`}
                  srcLang="pt-BR"
                  label="Português (Brasil)"
                />
              </video>
              <h3 className="p-4 text-base font-semibold">{title}</h3>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
