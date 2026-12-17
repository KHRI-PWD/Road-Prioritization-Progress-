# Kerala PWD Road Prioritisation Progress

Dashboard for division workbook ZIP exports. The shared snapshot contains office names and counts only. The original workbooks, road names, field values, Remarks and Suggestions stay outside the repository.

## Calculation

Each workbook is one division group and each populated Section worksheet is one Section. The ten prioritisation fields are identified by header. A road is complete when all ten fields are filled. Progress is filled fields divided by required fields. A Section or Division is complete when every listed road is complete.

Blank cells and unresolved placeholders count as pending. Valid “No” values count as filled. Remarks and Suggestions do not affect scoring. The blank Muvattupuzha template tab is excluded. If a newer export omits a previously published section, the update stops and identifies missing sections.

## Publish an updated snapshot

1. Download the full ZIP of the latest division workbooks.
2. In the dashboard select **Upload workbook ZIP**. The workbooks are read in your browser.
3. Review the counts, then select **Download snapshot JSON**.
4. Replace **progress.json** at the root of the default branch and commit the change. When GitHub Pages is enabled, GitHub publishes the updated shared snapshot.

## GitHub Pages setup

Open **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then select **main** and **/(root)** and save. Use the URL displayed once deployment completes.

For a local preview, serve this folder with Python's http.server and open http://localhost:8000/. ZIP import loads SheetJS and JSZip from pinned CDNs.
