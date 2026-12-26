/* The hand-written example page. Nothing here is clinically reviewed. */
export const FABRY = {
  name: 'Fabry Disease',
  aliases: ['Anderson-Fabry disease', 'Alpha-galactosidase A deficiency'],
  inheritance: 'X-linked',
  lastReviewed: null,
  overview: {
    middle_school: 'Fabry disease is a rare condition passed down in families. The body is missing an enzyme, which is a tiny protein machine that breaks down a fatty substance. Without that enzyme, the substance piles up inside cells and slowly causes trouble.',
    high_school: 'Fabry disease is an inherited disorder caused by a shortage of the enzyme alpha-galactosidase A. Without enough of it, a fatty substance called globotriaosylceramide (Gb3) builds up inside cells, especially in blood vessels, and gradually affects several organs.',
    undergraduate: 'Fabry disease is an X-linked lysosomal storage disorder caused by mutations in the GLA gene, which lowers alpha-galactosidase A activity. Globotriaosylceramide (Gb3) then accumulates in lysosomes of vascular endothelial and other cell types.',
    grad_med: 'Fabry disease (OMIM 301500) is an X-linked lysosomal storage disorder caused by pathogenic variants in GLA, which encodes alpha-galactosidase A. Reduced enzyme activity drives Gb3 and lyso-Gb3 accumulation in vascular endothelium, podocytes, and cardiomyocytes, with renal, cardiac, and cerebrovascular consequences.'
  },
  symptomsSummary: {
    middle_school: 'People with Fabry disease can have burning pain in their hands and feet, small dark red spots on the skin, and trouble sweating. Symptoms differ a lot from one person to the next.',
    high_school: 'Common symptoms include burning pain in the hands and feet (acroparesthesia), small dark red skin spots (angiokeratomas), reduced sweating, and stomach discomfort. Severity and the mix of symptoms vary widely between patients.',
    undergraduate: 'Clinical presentation includes acroparesthesia, angiokeratomas, hypohidrosis, corneal opacities, and gastrointestinal symptoms, with progression toward renal insufficiency, cardiomyopathy, and cerebrovascular events in adulthood.',
    grad_med: 'Presentation is heterogeneous, ranging from classic multisystem disease with early acroparesthesia and angiokeratoma to later-onset cardiac- or renal-predominant phenotypes. Genotype-phenotype correlation is imperfect, particularly in heterozygous females because of X-inactivation mosaicism.'
  },
  symptoms: [
    { text: 'Burning pain in hands and feet (acroparesthesia)', tier: 'established' },
    { text: 'Small dark red skin spots (angiokeratomas)', tier: 'established' },
    { text: 'Reduced sweating (hypohidrosis)', tier: 'supported' }
  ],
  genes: [
    { symbol: 'GLA', inheritance: 'X-linked', penetrance: 'Higher in males, variable in females', variants: ['Missense', 'Nonsense', 'Splice-site', 'Large deletion'], tier: 'established' }
  ],
  engineering: [
    {
      domain: 'Diagnostics', title: 'Measuring a missing enzyme', tier: 'established',
      body: {
        middle_school: 'Doctors can test a blood sample to see how well the enzyme is working. A gene test can then check the GLA gene for a change.',
        high_school: 'Diagnosis often starts with an assay that measures alpha-galactosidase A activity in blood. A second tool is a blood marker called lyso-Gb3, which gives clinicians a measurable signal to follow over time.',
        undergraduate: 'Enzyme activity assays and plasma lyso-Gb3 quantification serve as diagnostic and monitoring tools, and genetic sequencing of GLA confirms the variant.',
        grad_med: 'Diagnostic workup combines leukocyte or plasma alpha-Gal A activity, plasma lyso-Gb3 as a pharmacodynamic biomarker, and GLA sequencing. Because enzyme activity is less informative in heterozygous females, assay validation depends on genotype-aware thresholds and orthogonal confirmation.'
      }
    },
    {
      domain: 'Therapeutic design', title: 'Three ways to restore enzyme function', tier: 'established',
      body: {
        middle_school: 'One treatment gives patients a lab-made copy of the enzyme. Another uses a small molecule that helps the body\u2019s own enzyme hold its shape. A third idea, still being tested, gives cells a working copy of the gene.',
        high_school: 'Enzyme replacement therapy supplies a manufactured version of the enzyme by infusion. A chaperone drug binds a patient\u2019s own mutant enzyme and helps it fold correctly, which only works for certain variants. Gene therapy aims to give cells instructions for making the enzyme themselves and is still investigational.',
        undergraduate: 'Enzyme replacement therapy uses recombinant protein produced in cell culture. Pharmacological chaperones stabilize amenable mutant enzyme conformations. Gene therapy approaches use viral vectors to deliver a functional GLA sequence, and these remain investigational.',
        grad_med: 'Recombinant enzyme replacement is given by infusion. Chaperone therapy is oral and limited to patients whose GLA variant is amenable, which is confirmed in vitro. Vector-mediated GLA delivery remains in early clinical evaluation.'
      }
    },
    {
      domain: 'Open problem', title: 'Getting the enzyme where it is needed', tier: 'emerging',
      body: {
        middle_school: 'An infused enzyme has to travel through the body and reach the right organs. Some patients\u2019 bodies also make antibodies against the enzyme.',
        high_school: 'Infused enzyme must reach affected tissues such as the kidney and heart, and some patients develop antibodies against it.',
        undergraduate: 'Biodistribution of infused enzyme and the development of anti-drug antibodies are recognized challenges for current therapy.',
        grad_med: 'Tissue biodistribution of infused enzyme and immunogenicity, including anti-drug antibody formation, constrain current therapy.'
      }
    }
  ],
  current: [
    { name: 'Agalsidase beta (Fabrazyme)', how: 'Recombinant enzyme replacement therapy', year: '2003' },
    { name: 'Migalastat (Galafold)', how: 'Pharmacological chaperone that stabilizes amenable GLA variants', year: '2018' }
  ],
  emerging: [
    { name: 'Viral-vector GLA gene therapy', how: 'Delivers a functional GLA sequence to cells using a viral vector', stage: 'Early-phase trials' }
  ],
  timeline: [
    { year: '1898', title: 'First clinical descriptions', sig: 'foundational', summary: {
      middle_school: 'Two doctors, working separately, described the skin spots and symptoms of Fabry disease.',
      high_school: 'Johannes Fabry and William Anderson independently described the disease.',
      undergraduate: 'Fabry and Anderson independently described the disease, including angiokeratoma corporis diffusum.',
      grad_med: 'Independently reported by Fabry and Anderson, establishing angiokeratoma corporis diffusum as a defining cutaneous feature.' } },
    { year: '1967', title: 'The missing enzyme is identified', sig: 'foundational', summary: {
      middle_school: 'Scientists found out which enzyme the body was missing.',
      high_school: 'Researchers identified deficient alpha-galactosidase A activity as the cause.',
      undergraduate: 'Brady and colleagues identified deficient alpha-galactosidase A activity as the biochemical basis of the disease.',
      grad_med: 'Brady et al. established alpha-galactosidase A deficiency as the enzymatic defect underlying Gb3 accumulation.' } },
    { year: '2003', title: 'First enzyme replacement therapy approved', sig: 'foundational', summary: {
      middle_school: 'The first treatment that replaces the missing enzyme was approved.',
      high_school: 'Agalsidase beta became the first FDA-approved enzyme replacement therapy for Fabry disease.',
      undergraduate: 'FDA approval of agalsidase beta introduced the first therapy aimed at the underlying enzyme deficiency.',
      grad_med: 'Agalsidase beta received FDA approval as the first disease-specific enzyme replacement therapy for Fabry disease.' } },
    { year: '2018', title: 'Oral chaperone therapy approved', sig: 'incremental', summary: {
      middle_school: 'A pill treatment was approved for patients whose enzyme can be helped to fold correctly.',
      high_school: 'Migalastat, an oral chaperone, was approved in the US for patients with amenable GLA variants.',
      undergraduate: 'Migalastat, a pharmacological chaperone, gained US approval for patients with amenable GLA variants.',
      grad_med: 'Migalastat approval gave patients with amenable GLA variants an oral alternative to infused enzyme replacement.' } }
  ]
};
FABRY.curated = true;
FABRY.trialTerm = 'Fabry disease';
FABRY.errors = {};

