# SYNAPSE Demo Script

## Preparation

- Start PostgreSQL and confirm the configured local database is available.
- Start the backend and frontend in separate PowerShell terminals:

  ```powershell
  Set-Location C:\Users\Kshitiz\SYNAPSE\backend
  .\.venv\Scripts\Activate.ps1
  uvicorn app.main:app --host 127.0.0.1 --port 8000
  ```

  ```powershell
  Set-Location C:\Users\Kshitiz\SYNAPSE\frontend
  npm run dev -- --host 127.0.0.1 --port 5173
  ```

- Open `http://127.0.0.1:5173/`. All displayed records are synthetic.
- The current local database already contains the approved Apex review. Do not reset or overwrite it to replay a decision.

## 110-second walkthrough

### 0:00–0:12 — Overview

**Open:** `Overview`

**Show:** company records, resolved identities, pending reviews, leads, and the Apex demo journey.

**Say:** “SYNAPSE turns fragmented B2B records into evidence-backed identities and explainable sales signals. This workspace is synthetic; it is not connected to government or commercial data sources.”

### 0:12–0:27 — Find the fragmented records

**Click:** `Customer intelligence`. Keep the prefilled `Apex Robotics` search. Select `Apex Robotics Pvt Ltd` from the business-record list.

**Show:** the two preserved source records, their identity grouping, the similar-but-distinct Apex Robotics Components record, and the profile’s orders and evidence.

**Say:** “The two records have different names and source identifiers. Both remain available; resolution groups them without deleting their provenance.”

### 0:27–0:45 — Inspect resolution and human review

**Click:** `Data & resolution` → `Review audit`.

**Show:** the approved Apex candidate and its recorded decision. Then click `Pending matches` and inspect a candidate with a conflicting GSTIN; point to the contradiction and the capped rule-based score.

**Say:** “This Apex decision is already recorded in the current demo database. New uncertain candidates require a person to decide. Conflicting GSTINs are explicit contradictions, and weak similarity never merges records automatically.”

**Do not click** `Confirm match` on a conflicting GSTIN candidate. If the team needs to replay an approval, use a separate pristine demo database rather than resetting this reviewed workspace.

### 0:45–1:00 — Evidence-backed customer profile

**Click:** `Customer intelligence` → select `Apex Robotics Pvt Ltd`.

**Show:** source record IDs, GSTIN and location evidence, timestamps, confidence, recent orders, and the identity timeline.

**Say:** “Each displayed claim points back to a synthetic source record and observation time. Verified source observations are distinguished from inferred identity groupings and predicted needs.”

### 1:00–1:13 — Knowledge graph

**Click:** `Knowledge graph`. The Apex account is selected by default. Click a company node or a relationship edge.

**Show:** connected locations, people, orders, and products, then the inspector’s edge evidence and source record.

**Say:** “The graph is assembled from backend records. Selecting a link shows its evidence and confidence rather than presenting an unexplained relationship.”

### 1:13–1:28 — Lead discovery

**Click:** `Lead discovery`. Click the top prospect card, `Apex Industrial Automation Pvt Ltd`.

**Show:** the reference customer and matching industry/location fields in `WHY THIS RANKING?`.

**Say:** “The lead score is a similarity ranking against the selected account, not a probability or confirmed buying intent.”

### 1:28–1:50 — Next-need signal and close

**Click:** `Next-need prediction`.

**Show:** the Apex recommendations, peer purchase counts, interaction evidence, and the `Predicted, not confirmed` label.

**Say:** “These are rule-based purchase-affinity signals grounded in synthetic order and browsing history. SYNAPSE explains what supports each suggestion—and what is still only a prediction.”

**Close:** “SYNAPSE helps B2B teams resolve identities carefully, connect customer evidence, and prioritize the next conversation without hiding uncertainty.”

## Current-state note

The Apex match is already approved in the persistent local database, so this walkthrough demonstrates its audit trail instead of repeating the approval. Two other pending candidates currently have GSTIN contradictions. Review them as separate human decisions; do not approve them merely to make the queue empty.
