/** Educational context only. No personalised amino-acid or daily-macro calculation. */
export default function PostWorkoutRecoveryEducation() {
  return (
    <div data-pwn-recovery-education>
      <div data-pwn-amino-intro>
        <p data-pwn-eyebrow>Protein quality · beyond the number</p>
        <h5>The complete supply. The anabolic signal.</h5>
      </div>
      <figure data-pwn-amino-hierarchy aria-label="Complete protein supplies all nine essential amino acids; BCAAs and leucine are nested subsets">
        <div data-pwn-complete-protein><strong>Complete protein</strong><p>Supplies all nine essential amino acids.</p></div>
        <div data-pwn-amino-connector aria-hidden="true"><span>↓</span> supplies</div>
        <div data-pwn-eaa-set>
          <div data-pwn-amino-set-heading><strong>9 essential amino acids</strong><p>Required dietary building blocks for muscle protein synthesis.</p></div>
          <div data-pwn-eaa-members>
            <div data-pwn-bcaa-set>
              <strong>3 branched-chain amino acids</strong>
              <p>Three of the nine EAAs</p>
              <ul data-pwn-bcaa-members>
                <li data-pwn-leucine-member><strong>Leucine</strong><p>One of the three BCAAs, involved in activating anabolic signalling.</p></li>
                <li><strong>Isoleucine</strong></li><li><strong>Valine</strong></li>
              </ul>
            </div>
            <div data-pwn-other-eaas>
              <div data-pwn-amino-dots aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <span key={i} />)}</div>
              <strong>6 other EAAs</strong><p>Also needed as part of the complete essential amino acid supply.</p>
            </div>
          </div>
        </div>
        <figcaption>Membership diagram: BCAAs are part of the EAA group; leucine is part of the BCAA group.</figcaption>
      </figure>
      <aside data-pwn-amino-takeaway aria-label="Practical takeaway">
        <p data-pwn-eyebrow>Practical takeaway</p><p><strong>Choose a complete protein source.</strong> Leucine signalling alone cannot replace the complete supply of EAAs required for muscle protein synthesis.</p>
      </aside>
      <aside data-pwn-leucine-reference aria-label="Leucine: a qualified educational reference">
        <div><p data-pwn-leucine-number>≈ 2–3 <span>g leucine per feeding</span></p></div>
        <div><p><strong>A practical reference, not a universal threshold or an additional supplement requirement.</strong></p><p>Protein quality, age, the meal and individual circumstances influence the response. This is leucine within the protein serving.</p></div>
      </aside>
      <details data-pwn-amino-detail>
        <summary>Explore the supporting science and references</summary>
        <div>
          <h6>Digestion, availability and muscle protein synthesis</h6>
          <p>Digestion breaks dietary protein into smaller peptides and amino acids; absorption moves them from the gut into circulation. Amino acid availability describes the supply accessible to tissues. Muscle protein synthesis is the separate process of building new muscle proteins.</p>
          <h6>Why all nine essential amino acids matter</h6>
          <p>Nine essential amino acids must come from dietary intake. High-quality complete protein provides all nine, supplying the building blocks needed for muscle protein synthesis.</p>
          <p>Leucine, isoleucine and valine are three of the nine essential amino acids. BCAAs alone do not supply the complete essential amino acid profile needed to support the full muscle protein synthesis response. BCAA supplements are not necessary when adequate complete protein is consumed.</p>
          <p data-pwn-science-source>Evidence: <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC5477153/" target="_blank" rel="noreferrer">ISSN: protein and exercise</a>; <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC5568273/" target="_blank" rel="noreferrer">Wolfe: BCAAs and muscle protein synthesis</a>.</p>
          <h6>Leucine signalling and the limits of a fixed threshold</h6>
          <p>One of those nine, leucine helps activate anabolic signalling associated with muscle protein synthesis. Signalling alone cannot replace an adequate supply of the other essential amino acids.</p>
          <p>Approximately 2–3 g leucine per feeding is a commonly used sports nutrition reference. It is the leucine within the food or protein serving, not an additional supplement requirement.</p>
          <p>Protein quality, digestibility, age, the meal and individual circumstances influence the response. Research does not establish a single threshold that works for everyone; leucine alone cannot predict your muscle protein synthesis response. This tool does not prescribe a personalised leucine or BCAA dose.</p>
          <p data-pwn-science-source><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC10400406/" target="_blank" rel="noreferrer">Wilkinson et al. (2023): systematic review of leucine and postexercise muscle protein synthesis</a></p>
        </div>
      </details>
      <div data-pwn-recovery-principles>
        <div><h5>Purposeful protein timing</h5><p>Daily protein intake provides the foundation. A planned post-workout protein feeding is a meaningful way to support recovery; a protein-containing previous meal affects how urgently you need to eat. A universal rigid 30-minute window is not supported.</p></div>
        <div><h5>Refuelling is a different task</h5><p>Carbohydrate supports restoration of glycogen, the stored carbohydrate used during exercise. The urgency depends on the work performed and time before the next demanding session. Daily carbohydrate intake includes meals and snacks across the day; it is not a single post-workout dose or an addition to an hourly recovery strategy.</p></div>
      </div>
      <p data-pwn-science-source>Timing and recovery: <a href="https://doi.org/10.1186/s12970-017-0189-4" target="_blank" rel="noreferrer">ISSN nutrient timing position stand</a>.</p>
    </div>
  );
}
