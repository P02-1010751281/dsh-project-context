Continuing a title-authoring task. The attached `<stdin>` block is a second batch: 86 lines of `<id>\t<body>` from the same memory document (the first 148 entries already have titles).

Produce exactly one line per input line: `<id>\t<title>`

Title rules (same as batch one):
- at most 24 characters (CJK counts as 1);
- the label a person would type when searching for this fact, not a prefix of the body;
- you MAY add a synonym or shorter concept name the body does not contain;
- keep a code identifier when that identifier is the searchable name;
- never invent a fact, number, file name or claim absent from the body;
- do not reuse any title from batch one. Batch one's titles are here for reference only:

`sed -n '1,200p' /tmp/authored-titles-part1.tsv`

Input batch: read `/tmp/authored-input-missing.tsv` yourself.

Do not modify any file. Print only the 86 lines, no commentary, no fence.
