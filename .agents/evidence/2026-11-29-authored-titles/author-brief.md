Generate retrieval titles for the 234 memory entries listed in `/tmp/authored-input.tsv`.

Each line of that file is `<id>\t<body>`. For every entry produce exactly one line:

`<id>\t<title>`

Title rules:
- at most 24 characters (count CJK characters as 1);
- it is the label a person would type when looking for this fact, not a prefix of the body;
- prefer the words a user would search for, and you MAY add a synonym or shorter concept name the body itself does not contain (that is the point: the body often says "`maxMemoryChars` cap" where a user types "记忆超限");
- keep a code identifier when that identifier is the searchable name;
- never invent a fact, number, file name or claim that is not in the body;
- no two entries may share a title.

Read the input file yourself. Do not modify, create or delete any file. Print only the 234 lines, no commentary, no code fence.
