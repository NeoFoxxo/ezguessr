// The ready-made TIDAL playlists on the front page. Names and covers are copied from TIDAL, so the page
// shows them without asking for anything. Artists have their own name and photo instead of the playlist's.
// The cover is the part of its address after /images/.

export interface Preset {
  id: string;
  name: string;
  cover: string;
}

export const PRESETS: { category: string; playlists: Preset[] }[] = [
  {
    category: "Decades",
    playlists: [
      { id: "edf3b7d2-cb42-41d7-93c0-afa2a395521b", name: "TIDAL's Top Hits", cover: "5ba6fb0c/3350/41d0/9887/d2d640fc426a" },
      { id: "f589f9b8-d745-46aa-9278-0013421d6647", name: "Remember... the 2010s", cover: "93e42de2/4fed/4a03/a314/cbc009929ccc" },
      { id: "8f193f4a-73db-403b-a48f-293add12f6fd", name: "Remember... the 2000s", cover: "c00153fa/b475/4d82/9097/4f1b8b4fdf8f" },
      { id: "549e6e94-05f2-4c5c-91d5-92a08a03665a", name: "Remember... the 1990s", cover: "39dcfb02/fa45/4df4/ad1b/9bab68e34e3f" },
      { id: "bf26cb50-e07f-4d5c-9538-b7f8ec4291a0", name: "Remember... the 1980s", cover: "80672164/a7ce/4794/a34e/565076c0f19c" },
      { id: "e62a74be-853d-47d2-b1cd-61706efd1f43", name: "Remember... the 1970s", cover: "154d6555/8bdf/450a/86e2/cafacf0b0cff" },
      { id: "2e99533a-aff5-42ad-9bed-387eba081427", name: "Remember... the 1960s", cover: "41e4f3cb/1566/4142/82ce/f79b364e9ded" },
    ],
  },
  {
    category: "Genres",
    playlists: [
      { id: "ed9f3bf6-2149-4f18-b664-a56ff27ea130", name: "Viral Hype: Rap", cover: "0ff6c500/edab/4486/95f9/355a1324f512" },
      { id: "406948b1-a8d4-493d-9672-90df47580540", name: "Rap Hits", cover: "b10dcce4/abf3/4ae2/a84e/9dc028803e17" },
      { id: "36ea71a8-445e-41a4-82ab-6628c581535d", name: "Pop Hits", cover: "0685b6c1/c5b5/4aab/a57f/6d5cc5c58abe" },
      { id: "94fe2b9b-096d-4b39-8129-d5b8e774e9b3", name: "Rock Hits", cover: "29798a19/7c48/41ab/8b50/a0f23ea02bb4" },
      { id: "9262301e-58de-4eb9-b73c-d62cecd15689", name: "2010s Hip-Hop Hits", cover: "8341c065/fc5f/4946/9c19/1a974e32c589" },
      { id: "626d146b-04f6-4936-bbf6-a65318f740a1", name: "2010s Pop Hits", cover: "1892897c/292c/469b/8d11/24261d89e82d" },
      { id: "b175c792-9e49-4b8d-8e03-f0b92eb6d7ab", name: "2010s Rock Hits", cover: "c1e35cf3/2ed5/410f/8736/6aebbf6b829e" },
      { id: "a5585e6d-9195-449a-810d-0cad5698298f", name: "2000s Hip-Hop Hits", cover: "1040504b/822c/4c47/8cb7/268c907824eb" },
      { id: "f236382d-8bcc-424f-afe7-b59ed9146d7b", name: "2000s Pop Hits", cover: "9c635e33/90e9/43b4/b818/983cfe15302c" },
      { id: "bddc879c-2ba2-448d-b51a-b645918c35ab", name: "2000s Rock Hits", cover: "0da4f35d/1dcd/489f/aca8/af8adf2d6d5c" },
      { id: "ee22e2dd-7edd-4f13-890f-e2eb1756f393", name: "1990s Rock Hits", cover: "0c761513/ab06/47ba/9274/ecbf27dbe6ca" },
      { id: "9c09f6bb-2bae-407e-81f7-312d4626151b", name: "1990s Hip-Hop Hits", cover: "185d4ec3/b46e/492d/94f6/b4699eb5b86a" },
      { id: "71b4ec9a-a1d9-464b-8615-82d169c6c64d", name: "1990s Pop Hits", cover: "0371f653/3d8e/4508/9350/3d9ca2bccc7c" },
      { id: "9f55315e-43be-4010-b29e-17c84a710f73", name: "1980s Pop Hits", cover: "ae6c4043/4c7f/4f15/aabc/ff472ea695bd" },
      { id: "661b39f3-b6ba-422d-87a1-d035fd28c8d6", name: "1980s Rock Hits", cover: "c5fa2666/c021/4ab5/b227/d8cbf7c86353" },
      { id: "00ac695e-f896-4204-840b-aa9a686b54ee", name: "1980s Hip-Hop Hits", cover: "cc81e5e7/0887/46d2/b5af/3276ffefb54b" },
    ],
  },
  {
    category: "Artists",
    playlists: [
      { id: "d8a61029-856c-49d8-b916-53cb1163e7b3", name: "Car Seat Headrest", cover: "682700f6/6d4a/4fde/9bf6/1611e9ba6792" },
      { id: "9e4e21fc-b5b7-462e-84cb-f9ccb61b9ca6", name: "Lorde", cover: "6cbc82f1/c115/4792/998c/63e3b4c3d88b" },
      { id: "8d2777a4-f89a-475a-b228-881ab26522a4", name: "Oasis", cover: "17ef5648/4848/4374/ade3/26da8833fd11" },
      { id: "a0ff5c1e-b239-444c-bbbf-5291b9337326", name: "The Rolling Stones", cover: "a0522e3a/e677/4571/9ff4/e4f97a4e4af7" },
      { id: "e4b43fa9-20de-4c15-b187-0c489b5b1016", name: "Bladee", cover: "c0622d31/532f/4627/b230/130463346fee" },
      { id: "6d3cecfa-6f83-4b94-8bcf-343623917b4f", name: "Jane Remover", cover: "3cc5ea41/de12/4e2c/8427/e727249ee45e" },
      { id: "1a415ce4-d63f-4e98-9dfd-1d03a6e67746", name: "Flume", cover: "27dc856a/291d/4b97/82bd/2db30445bb21" },
      { id: "b14c1856-e076-41e9-bb2a-d62db901f259", name: "Twenty One Pilots", cover: "7bce78ef/93c7/48c4/99f9/64691f226d71" },
    ],
  },
];
