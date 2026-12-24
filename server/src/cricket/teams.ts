export interface TeamRoster {
  name: string;
  shortName: string;
  color: string;
  batters: string[];
  bowlers: string[];
}

export const DEMO_TEAMS: { teamA: TeamRoster; teamB: TeamRoster } = {
  teamA: {
    name: 'Mumbai Strikers',
    shortName: 'MI',
    color: '#004BA0',
    batters: [
      'Rohit Sharma',
      'Ishan Kishan',
      'Suryakumar Yadav',
      'Tilak Varma',
      'Hardik Pandya',
      'Tim David',
      'Nehal Wadhera',
      'Gerald Coetzee',
      'Piyush Chawla',
      'Jasprit Bumrah',
      'Akash Madhwal',
    ],
    bowlers: [
      'Jasprit Bumrah',
      'Gerald Coetzee',
      'Hardik Pandya',
      'Piyush Chawla',
      'Akash Madhwal',
    ],
  },
  teamB: {
    name: 'Bengaluru Challengers',
    shortName: 'RCB',
    color: '#EC1C24',
    batters: [
      'Virat Kohli',
      'Faf du Plessis',
      'Rajat Patidar',
      'Glenn Maxwell',
      'Cameron Green',
      'Dinesh Karthik',
      'Mahipal Lomror',
      'Karn Sharma',
      'Mohammed Siraj',
      'Yash Dayal',
      'Lockie Ferguson',
    ],
    bowlers: [
      'Mohammed Siraj',
      'Lockie Ferguson',
      'Yash Dayal',
      'Glenn Maxwell',
      'Cameron Green',
    ],
  },
};
