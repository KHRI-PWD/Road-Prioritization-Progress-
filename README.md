# Kerala PWD Road Prioritisation Progress

Dashboard for division workbook ZIP exports. The shared snapshot contains office names and counts only. The original workbooks, road names, field values, Remarks and Suggestions stay outside the repository.

## Calculation

Each workbook is one division group and each populated Section worksheet is one Section. The ten prioritisation fields are identified by header. A road is complete when all ten fields are filled. Progress is filled fields divided by required fields. A Section or Division is complete when every listed road is complete.

Blank cells and unresolved placeholders count as pending. Valid “No” values count as filled. Remarks and Suggestions do not affect priority scoring. The separate **Suggestions Progress** view counts a Section as entered if its Suggestions column contains an entry below the header, including an explicit Nil. Only the entry status is published. A missing Suggestions heading or older snapshot is shown as not measured. The blank Muvattupuzha template tab is excluded. If a newer export omits a previously published section, the update stops and identifies missing sections.

## Publish an updated snapshot

1. Download the full ZIP of the latest division workbooks.
2. In the dashboard select **Upload workbook ZIP**. The workbooks are read in your browser.
3. Review the counts, select **Publish results**, and supply a GitHub fine-grained token for this repository with Contents read and write access. Enable **Remember on this browser** on a trusted private profile to publish with one click after the first successful publication. The credential is encrypted in that browser and sent only to GitHub's API. **Forget saved token** removes it locally.
4. Wait for the shared page to confirm that the updated results are live. The header shows the last published time in IST. GitHub Pages deploys changes from main.
5. **Download snapshot JSON** remains available if you need to publish by committing progress.json manually.

## GitHub Pages setup

Open **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then select **main** and **/(root)** and save. Use the URL displayed once deployment completes.

For a local preview, serve this folder with Python's http.server and open http://localhost:8000/. ZIP import loads SheetJS and JSZip from pinned CDNs.
