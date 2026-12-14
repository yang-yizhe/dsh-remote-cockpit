# Demo script (15 seconds)

Record a real session; do not fabricate features that are still gated.

1. Paste `ssh -p <port> <user>@<host>` into the Cockpit.
2. Show the host-key fingerprint and click **Trust and connect**.
3. The Monitor tab lights up: CPU/GPU hero charts, memory, disk.
4. Add a plan: Step 1 shell `python train.py`; Step 2 prompt “read eval.log; if accuracy > 85% back up the weights, else halve the learning rate and resubmit”.
5. Ready steps execute automatically; show Step 1 completing and Step 2 being sent to the target session.
6. Open Tunnel, show JupyterLab in the right-sidebar browser tab.
7. Open a remote Markdown file in a right-sidebar tab and save an edit.

Record only against a real server. If any of these are still gated, label the clip as a preview and omit that segment.
