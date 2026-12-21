// Original Indonesian reminders. Detailed rulings remain with the Storyteller.
export const scripts={tb:'Trouble Brewing',bmr:'Bad Moon Rising',snv:'Sects & Violets'};
export const editions={
  bmr:{
    Townsfolk:{
      Grandmother:'Kamu mengenal satu pemain Good dan karakternya. Jika Demon membunuhnya, kamu juga mati.',
      Sailor:'Tiap malam pilih pemain hidup. Salah satu dari kalian mabuk hingga senja. Saat kemampuanmu aktif kamu tidak bisa mati.',
      Chambermaid:'Tiap malam pilih dua pemain hidup lain. Pelajari berapa yang bangun karena kemampuan mereka sendiri malam ini.',
      Exorcist:'Mulai malam kedua pilih pemain berbeda dari malam sebelumnya. Demon yang terpilih mengenalmu dan tidak bangun malam itu.',
      Innkeeper:'Mulai malam kedua lindungi dua pemain dari kematian malam itu. Salah satunya mabuk hingga senja.',
      Gambler:'Mulai malam kedua tebak karakter seorang pemain setiap malam. Tebakan salah membunuhmu.',
      Gossip:'Sekali tiap siang kamu boleh membuat pernyataan publik. Bila benar, seseorang mati malam itu.',
      Courtier:'Sekali dalam game saat malam pilih karakter untuk dibuat mabuk selama tiga malam dan tiga siang.',
      Professor:'Sekali dalam game mulai malam kedua, pilih pemain mati. Jika Townsfolk, ia hidup kembali.',
      Minstrel:'Saat Minion mati dieksekusi, semua pemain selain kamu dan Traveller mabuk hingga senja berikutnya.',
      'Tea Lady':'Jika kedua tetangga hidupmu Good, keduanya tidak bisa mati.',
      Pacifist:'Pemain Good yang dieksekusi bisa selamat.',
      Fool:'Kamu selamat dari kejadian pertama yang seharusnya membunuhmu.'
    },
    Outsider:{
      Goon:'Pemain pertama yang memilihmu dengan kemampuan setiap malam menjadi mabuk hingga senja. Tim kamu mengikuti timnya.',
      Lunatic:'Kamu mengira dirimu Demon. Demon asli mengetahui identitasmu dan pilihan targetmu. ST perlu menyamarkan peran ini.',
      Tinker:'Kamu bisa mati kapan saja atas keputusan ST.',
      Moonchild:'Saat mengetahui kematianmu, segera pilih pemain hidup secara publik. Jika Good, ia mati malam itu.'
    },
    Minion:{
      Godfather:'Kamu mengetahui jenis Outsider yang bermain. Setelah Outsider mati siang hari, pilih korban malam itu. Setup mengubah jumlah Outsider satu.',
      "Devil's Advocate":'Tiap malam pilih pemain hidup berbeda dari malam sebelumnya. Ia selamat bila dieksekusi besok.',
      Assassin:'Sekali dalam game mulai malam kedua, pilih pemain untuk dibunuh meski ada perlindungan.',
      Mastermind:'Bila eksekusi Demon seharusnya mengakhiri game, lanjut satu hari. Tim pemain yang dieksekusi pada hari tambahan kalah.'
    },
    Demon:{
      Zombuul:'Mulai malam kedua, bunuh seseorang jika kemarin tidak ada kematian. Kematian pertamamu hanya tampak nyata.',
      Pukka:'Tiap malam racuni satu pemain. Target sebelumnya kemudian mati dan tidak lagi keracunan.',
      Shabaloth:'Mulai malam kedua, bunuh dua target tiap malam. Salah satu target mati dari malam sebelumnya bisa hidup lagi.',
      Po:'Mulai malam kedua, boleh bunuh satu pemain. Jika terakhir memilih tidak menyerang, pilih tiga korban.'
    }
  },
  snv:{
    Townsfolk:{
      Clockmaker:'Di awal, ketahui jarak kursi terpendek antara Demon dan Minion.',
      Dreamer:'Tiap malam pilih pemain lain selain Traveller. Kamu mendapat dua kemungkinan karakter, satu Good dan satu Evil. Salah satunya benar.',
      'Snake Charmer':'Tiap malam pilih pemain hidup. Jika Demon, kalian bertukar karakter dan tim. Snake Charmer baru keracunan.',
      Mathematician:'Tiap malam ketahui jumlah pemain yang kemampuannya menyimpang akibat karakter lain sejak fajar.',
      Flowergirl:'Mulai malam kedua ketahui apakah Demon ikut voting kemarin.',
      'Town Crier':'Mulai malam kedua ketahui apakah ada Minion yang menominasikan kemarin.',
      Oracle:'Mulai malam kedua ketahui jumlah pemain mati yang Evil.',
      Savant:'Tiap siang kamu boleh menemui ST secara privat untuk dua informasi, satu benar dan satu salah.',
      Seamstress:'Sekali saat malam pilih dua pemain lain untuk mengetahui apakah tim mereka sama.',
      Philosopher:'Sekali saat malam ambil kemampuan karakter Good. Pemilik asli kemampuan itu menjadi mabuk jika ada.',
      Artist:'Sekali saat siang ajukan pertanyaan ya atau tidak secara privat kepada ST.',
      Juggler:'Pada siang pertamamu tebak hingga lima pasangan pemain dan karakter secara terbuka. Malamnya ketahui jumlah yang tepat.',
      Sage:'Jika Demon membunuhmu, kamu mendapat dua nama yang salah satunya Demon.'
    },
    Outsider:{
      Mutant:'Jika kamu meyakinkan orang bahwa kamu Outsider, kamu bisa dieksekusi.',
      Sweetheart:'Kematianmu membuat seorang pemain mabuk.',
      Barber:'Saat kamu mati, malam itu Demon boleh menukar karakter dua pemain selain Demon lain.',
      Klutz:'Begitu tahu kamu mati, pilih pemain hidup secara publik. Jika ia Evil, timmu kalah.'
    },
    Minion:{
      'Evil Twin':'Kamu dan satu lawan saling mengenal. Good kalah bila kembaran Good dieksekusi dan tidak bisa menang selama keduanya hidup.',
      Witch:'Tiap malam pilih pemain. Jika ia menominasikan besok ia mati. Kemampuan hilang saat tersisa tiga pemain hidup.',
      Cerenovus:'Tiap malam pilih pemain dan karakter Good. Besok ia berisiko dieksekusi bila tidak berusaha meyakinkan orang bahwa ia karakter itu.',
      'Pit-Hag':'Mulai malam kedua kamu boleh mengubah seorang pemain menjadi karakter yang belum ada. Jika membuat Demon, ST menentukan kematian malam itu.'
    },
    Demon:{
      'Fang Gu':'Mulai malam kedua pilih korban. Outsider pertama yang berhasil kamu bunuh menjadi Fang Gu Evil dan kamu mati menggantikannya. Tambah satu Outsider.',
      Vigormortis:'Mulai malam kedua pilih korban. Minion yang kamu bunuh tetap berkemampuan dan meracuni satu tetangga Townsfolk. Kurangi satu Outsider.',
      'No Dashii':'Mulai malam kedua pilih korban. Townsfolk terdekat di masing-masing sisi kamu keracunan.',
      Vortox:'Mulai malam kedua pilih korban. Informasi dari kemampuan Townsfolk harus salah. Evil menang jika sehari berlalu tanpa eksekusi.'
    }
  }
};
export const travellers={
  tb:{
    Thief:'Tiap malam pilih pemain lain. Suaranya besok mengurangi hitungan sebanyak satu.',
    Bureaucrat:'Tiap malam pilih pemain lain. Suaranya besok bernilai tiga.',
    Gunslinger:'Sekali tiap siang setelah voting pertama selesai, kamu boleh membunuh salah satu pemberi suara.',
    Scapegoat:'Saat rekan setim dieksekusi, kamu bisa dieksekusi menggantikannya.',
    Beggar:'Kamu selalu sadar dan sehat. Kamu memerlukan token untuk voting. Pemain mati boleh menyerahkan token secara sukarela dan kamu mengetahui tim pemberi.'
  },
  bmr:{
    Apprentice:'Kamu mendapat kemampuan Townsfolk jika Good atau kemampuan Minion jika Evil.',
    Matron:'Tiap siang kamu boleh menukar kursi hingga tiga pasang pemain. Pemain dilarang meninggalkan kursi untuk bicara privat.',
    Judge:'Sekali dalam game untuk nominasi orang lain, kamu boleh memaksakan atau menggagalkan eksekusi.',
    Voudon:'Hanya kamu dan pemain mati yang boleh voting. Tidak perlu token atau ambang 50%.',
    Bishop:'Hanya ST yang menominasikan. Setidaknya satu pemain dari tim lawanmu harus dinominasikan tiap hari.'
  },
  snv:{
    Barista:'Tiap malam ST memilih pemain yang menjadi sadar, sehat dan mendapat info benar hingga senja, atau menggunakan kemampuan dua kali.',
    Harlot:'Mulai malam kedua pilih pemain hidup yang bersedia. Kamu mengetahui karakternya, tetapi kalian berdua bisa mati.',
    Butcher:'Setelah eksekusi harian, kamu boleh mengajukan nominasi tambahan.',
    Deviant:'Jika kamu lucu hari ini, kamu tidak bisa mati karena pengasingan.',
    'Bone Collector':'Sekali mulai malam kedua pilih pemain mati untuk memulihkan kemampuannya hingga senja.'
  },
  experimental:{
    Cacklejack:'Tiap siang pilih pemain. Malamnya pemain lain berganti karakter.',
    Gangster:'Sekali tiap siang, kamu boleh membunuh satu tetangga hidup dengan izin tetangga hidupmu yang lain.',
    Gnome:'Semua tahu satu pemain yang setim denganmu. Kamu boleh membunuh siapa pun yang menominasikannya.'
  }
};
export const fabled={
  Angel:'ST dapat memberi konsekuensi pada orang yang menyebabkan kematian pemain baru.',
  Buddhist:'Pemain berpengalaman diam selama dua menit pertama setiap siang.',
  Doomsayer:'Saat sedikitnya empat pemain hidup, setiap pemain hidup boleh sekali dalam game meminta secara publik agar seseorang di timnya mati.',
  Fiddler:'Untuk mengakhiri game, Demon memilih lawan dan grup menentukan tim pemenang lewat pilihan antara keduanya.',
  "Hell's Librarian":'ST bisa memberi konsekuensi bila pemain tetap bicara setelah diminta diam.',
  Revolutionary:'Sepasang tetangga diketahui selalu setim. Salah satunya bisa terdaftar keliru sekali dalam game.',
  Toymaker:'Demon dan Minion saling mengenal dan Demon mendapat tiga bluff. Demon perlu melewatkan satu serangan untuk menang.',
  Djinn:'ST menjelaskan aturan khusus untuk interaksi karakter yang memerlukan penyesuaian.',
  Duchess:'Tiap siang tiga pemain boleh menemui ST bersama untuk mengetahui malam berikutnya berapa yang Evil. Salah satunya mendapat info keliru.',
  Fibbin:'Sekali dalam game, seorang pemain Good mungkin mendapat informasi salah.',
  Sentinel:'Jumlah Outsider saat setup bisa bertambah atau berkurang satu.',
  'Spirit of Ivory':'Batasi penambahan pemain Evil sehingga tidak lebih dari satu melebihi jumlah awal.',
  'Deus ex Fiasco':'ST akan melakukan setidaknya satu kesalahan, memperbaikinya dan mengakuinya secara publik.',
  Ferryman:'Pada hari terakhir semua pemain mati memperoleh kembali token suara.'
};
