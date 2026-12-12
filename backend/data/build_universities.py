"""Builds data/universities.json — the curated directory of German higher-education
institutions that Kompass seeds into its database and syncs to Notion.

Each row: (name, english_name, city, state_code, kind, domain, sponsor)
kind:    U = university, TU = technical university, UAS = university of applied sciences,
         ART = art / music / film, MED = specialised (medicine, sport, veterinary)
sponsor: public | private

Admission URLs listed in VERIFIED were checked against the official university page
(December 2026). Everything else points at the homepage and is flagged "Verify" so
that the portal checker / an editor in Notion can replace it with the exact page.
"""
import json, re, unicodedata, datetime, pathlib

STATES = {
    "BW": "Baden-Württemberg", "BY": "Bavaria", "BE": "Berlin", "BB": "Brandenburg",
    "HB": "Bremen", "HH": "Hamburg", "HE": "Hesse", "MV": "Mecklenburg-Vorpommern",
    "NI": "Lower Saxony", "NW": "North Rhine-Westphalia", "RP": "Rhineland-Palatinate",
    "SL": "Saarland", "SN": "Saxony", "ST": "Saxony-Anhalt", "SH": "Schleswig-Holstein",
    "TH": "Thuringia",
}

ROWS = [
    # ---------------- Baden-Württemberg
    ("Albert-Ludwigs-Universität Freiburg", "University of Freiburg", "Freiburg", "BW", "U", "uni-freiburg.de", "public"),
    ("Ruprecht-Karls-Universität Heidelberg", "Heidelberg University", "Heidelberg", "BW", "U", "uni-heidelberg.de", "public"),
    ("Karlsruher Institut für Technologie", "Karlsruhe Institute of Technology (KIT)", "Karlsruhe", "BW", "TU", "kit.edu", "public"),
    ("Universität Konstanz", "University of Konstanz", "Konstanz", "BW", "U", "uni-konstanz.de", "public"),
    ("Universität Mannheim", "University of Mannheim", "Mannheim", "BW", "U", "uni-mannheim.de", "public"),
    ("Universität Stuttgart", "University of Stuttgart", "Stuttgart", "BW", "TU", "uni-stuttgart.de", "public"),
    ("Eberhard Karls Universität Tübingen", "University of Tübingen", "Tübingen", "BW", "U", "uni-tuebingen.de", "public"),
    ("Universität Ulm", "Ulm University", "Ulm", "BW", "U", "uni-ulm.de", "public"),
    ("Universität Hohenheim", "University of Hohenheim", "Stuttgart", "BW", "U", "uni-hohenheim.de", "public"),
    ("Hochschule Aalen", "Aalen University", "Aalen", "BW", "UAS", "hs-aalen.de", "public"),
    ("Hochschule Albstadt-Sigmaringen", "Albstadt-Sigmaringen University", "Sigmaringen", "BW", "UAS", "hs-albsig.de", "public"),
    ("Hochschule Biberach", "Biberach University of Applied Sciences", "Biberach", "BW", "UAS", "hochschule-bc.de", "public"),
    ("Hochschule Esslingen", "Esslingen University", "Esslingen", "BW", "UAS", "hs-esslingen.de", "public"),
    ("Hochschule Furtwangen", "Furtwangen University", "Furtwangen", "BW", "UAS", "hs-furtwangen.de", "public"),
    ("Hochschule Heilbronn", "Heilbronn University", "Heilbronn", "BW", "UAS", "hs-heilbronn.de", "public"),
    ("Hochschule Karlsruhe", "Karlsruhe University of Applied Sciences", "Karlsruhe", "BW", "UAS", "h-ka.de", "public"),
    ("HTWG Hochschule Konstanz", "HTWG Konstanz", "Konstanz", "BW", "UAS", "htwg-konstanz.de", "public"),
    ("Technische Hochschule Mannheim", "Mannheim University of Applied Sciences", "Mannheim", "BW", "UAS", "hs-mannheim.de", "public"),
    ("Hochschule Offenburg", "Offenburg University", "Offenburg", "BW", "UAS", "hs-offenburg.de", "public"),
    ("Hochschule Pforzheim", "Pforzheim University", "Pforzheim", "BW", "UAS", "hs-pforzheim.de", "public"),
    ("RWU Hochschule Ravensburg-Weingarten", "Ravensburg-Weingarten University", "Weingarten", "BW", "UAS", "rwu.de", "public"),
    ("Hochschule Reutlingen", "Reutlingen University", "Reutlingen", "BW", "UAS", "reutlingen-university.de", "public"),
    ("Hochschule für Technik Stuttgart", "Stuttgart University of Applied Sciences", "Stuttgart", "BW", "UAS", "hft-stuttgart.de", "public"),
    ("Hochschule der Medien Stuttgart", "Stuttgart Media University", "Stuttgart", "BW", "UAS", "hdm-stuttgart.de", "public"),
    ("Technische Hochschule Ulm", "Ulm University of Applied Sciences", "Ulm", "BW", "UAS", "thu.de", "public"),
    ("Hochschule für Wirtschaft und Umwelt Nürtingen-Geislingen", "HfWU Nürtingen-Geislingen", "Nürtingen", "BW", "UAS", "hfwu.de", "public"),
    ("Hochschule für Forstwirtschaft Rottenburg", "Rottenburg University of Applied Forest Sciences", "Rottenburg", "BW", "UAS", "hs-rottenburg.net", "public"),
    ("Duale Hochschule Baden-Württemberg", "Baden-Wuerttemberg Cooperative State University (DHBW)", "Stuttgart", "BW", "UAS", "dhbw.de", "public"),
    ("SRH University", "SRH University", "Heidelberg", "BW", "UAS", "srh-university.de", "private"),
    ("Zeppelin Universität", "Zeppelin University", "Friedrichshafen", "BW", "U", "zu.de", "private"),
    ("Hochschule für Gestaltung Karlsruhe", "Karlsruhe University of Arts and Design", "Karlsruhe", "BW", "ART", "hfg-karlsruhe.de", "public"),
    # ---------------- Bavaria
    ("Technische Universität München", "Technical University of Munich (TUM)", "Munich", "BY", "TU", "tum.de", "public"),
    ("Ludwig-Maximilians-Universität München", "LMU Munich", "Munich", "BY", "U", "lmu.de", "public"),
    ("Friedrich-Alexander-Universität Erlangen-Nürnberg", "FAU Erlangen-Nürnberg", "Erlangen", "BY", "U", "fau.eu", "public"),
    ("Julius-Maximilians-Universität Würzburg", "University of Würzburg", "Würzburg", "BY", "U", "uni-wuerzburg.de", "public"),
    ("Universität Regensburg", "University of Regensburg", "Regensburg", "BY", "U", "uni-regensburg.de", "public"),
    ("Universität Augsburg", "University of Augsburg", "Augsburg", "BY", "U", "uni-augsburg.de", "public"),
    ("Universität Bayreuth", "University of Bayreuth", "Bayreuth", "BY", "U", "uni-bayreuth.de", "public"),
    ("Otto-Friedrich-Universität Bamberg", "University of Bamberg", "Bamberg", "BY", "U", "uni-bamberg.de", "public"),
    ("Universität Passau", "University of Passau", "Passau", "BY", "U", "uni-passau.de", "public"),
    ("Katholische Universität Eichstätt-Ingolstadt", "Catholic University of Eichstätt-Ingolstadt", "Eichstätt", "BY", "U", "ku.de", "public"),
    ("Technische Universität Nürnberg", "University of Technology Nuremberg (UTN)", "Nuremberg", "BY", "TU", "utn.de", "public"),
    ("Hochschule München", "Munich University of Applied Sciences (HM)", "Munich", "BY", "UAS", "hm.edu", "public"),
    ("Technische Hochschule Nürnberg Georg Simon Ohm", "Nuremberg Institute of Technology", "Nuremberg", "BY", "UAS", "th-nuernberg.de", "public"),
    ("Technische Hochschule Deggendorf", "Deggendorf Institute of Technology", "Deggendorf", "BY", "UAS", "th-deg.de", "public"),
    ("Technische Hochschule Ingolstadt", "Technische Hochschule Ingolstadt (THI)", "Ingolstadt", "BY", "UAS", "thi.de", "public"),
    ("Technische Hochschule Rosenheim", "Rosenheim Technical University of Applied Sciences", "Rosenheim", "BY", "UAS", "th-rosenheim.de", "public"),
    ("Hochschule Coburg", "Coburg University of Applied Sciences", "Coburg", "BY", "UAS", "hs-coburg.de", "public"),
    ("Hochschule Hof", "Hof University of Applied Sciences", "Hof", "BY", "UAS", "hof-university.de", "public"),
    ("Hochschule Kempten", "Kempten University of Applied Sciences", "Kempten", "BY", "UAS", "hs-kempten.de", "public"),
    ("Hochschule Landshut", "Landshut University of Applied Sciences", "Landshut", "BY", "UAS", "haw-landshut.de", "public"),
    ("Ostbayerische Technische Hochschule Regensburg", "OTH Regensburg", "Regensburg", "BY", "UAS", "oth-regensburg.de", "public"),
    ("Ostbayerische Technische Hochschule Amberg-Weiden", "OTH Amberg-Weiden", "Amberg", "BY", "UAS", "oth-aw.de", "public"),
    ("Technische Hochschule Aschaffenburg", "Aschaffenburg University of Applied Sciences", "Aschaffenburg", "BY", "UAS", "th-ab.de", "public"),
    ("Technische Hochschule Augsburg", "Augsburg Technical University of Applied Sciences", "Augsburg", "BY", "UAS", "tha.de", "public"),
    ("Hochschule Neu-Ulm", "Neu-Ulm University of Applied Sciences", "Neu-Ulm", "BY", "UAS", "hnu.de", "public"),
    ("Technische Hochschule Würzburg-Schweinfurt", "THWS Würzburg-Schweinfurt", "Würzburg", "BY", "UAS", "thws.de", "public"),
    ("Hochschule Weihenstephan-Triesdorf", "Weihenstephan-Triesdorf University of Applied Sciences", "Freising", "BY", "UAS", "hswt.de", "public"),
    ("Akademie der Bildenden Künste München", "Academy of Fine Arts Munich", "Munich", "BY", "ART", "adbk.de", "public"),
    ("Hochschule für Musik und Theater München", "University of Music and Performing Arts Munich", "Munich", "BY", "ART", "hmtm.de", "public"),
    # ---------------- Berlin
    ("Freie Universität Berlin", "Freie Universität Berlin", "Berlin", "BE", "U", "fu-berlin.de", "public"),
    ("Humboldt-Universität zu Berlin", "Humboldt University of Berlin", "Berlin", "BE", "U", "hu-berlin.de", "public"),
    ("Technische Universität Berlin", "Technische Universität Berlin", "Berlin", "BE", "TU", "tu.berlin", "public"),
    ("Charité – Universitätsmedizin Berlin", "Charité – Universitätsmedizin Berlin", "Berlin", "BE", "MED", "charite.de", "public"),
    ("Universität der Künste Berlin", "Berlin University of the Arts (UdK)", "Berlin", "BE", "ART", "udk-berlin.de", "public"),
    ("Hochschule für Technik und Wirtschaft Berlin", "HTW Berlin – University of Applied Sciences", "Berlin", "BE", "UAS", "htw-berlin.de", "public"),
    ("Berliner Hochschule für Technik", "Berlin University of Applied Sciences and Technology (BHT)", "Berlin", "BE", "UAS", "bht-berlin.de", "public"),
    ("Hochschule für Wirtschaft und Recht Berlin", "Berlin School of Economics and Law (HWR)", "Berlin", "BE", "UAS", "hwr-berlin.de", "public"),
    ("Alice Salomon Hochschule Berlin", "Alice Salomon University of Applied Sciences", "Berlin", "BE", "UAS", "ash-berlin.eu", "public"),
    ("Hochschule für Musik Hanns Eisler Berlin", "Hanns Eisler School of Music Berlin", "Berlin", "BE", "ART", "hfm-berlin.de", "public"),
    ("Kunsthochschule Berlin-Weißensee", "Weißensee Academy of Art Berlin", "Berlin", "BE", "ART", "kh-berlin.de", "public"),
    ("Hertie School", "Hertie School", "Berlin", "BE", "U", "hertie-school.org", "private"),
    ("ESMT Berlin", "ESMT Berlin", "Berlin", "BE", "U", "esmt.berlin", "private"),
    ("CODE University of Applied Sciences", "CODE University of Applied Sciences", "Berlin", "BE", "UAS", "code.berlin", "private"),
    ("Berlin School of Business and Innovation", "Berlin School of Business and Innovation (BSBI)", "Berlin", "BE", "UAS", "berlinsbi.com", "private"),
    ("University of Europe for Applied Sciences", "University of Europe for Applied Sciences", "Berlin", "BE", "UAS", "ue-germany.com", "private"),
    # ---------------- Brandenburg
    ("Universität Potsdam", "University of Potsdam", "Potsdam", "BB", "U", "uni-potsdam.de", "public"),
    ("Hasso-Plattner-Institut", "Hasso Plattner Institute (Digital Engineering Faculty, Univ. of Potsdam)", "Potsdam", "BB", "U", "hpi.de", "private"),
    ("Brandenburgische Technische Universität Cottbus-Senftenberg", "BTU Cottbus-Senftenberg", "Cottbus", "BB", "TU", "b-tu.de", "public"),
    ("Europa-Universität Viadrina", "European University Viadrina", "Frankfurt (Oder)", "BB", "U", "europa-uni.de", "public"),
    ("Technische Hochschule Brandenburg", "Brandenburg University of Applied Sciences", "Brandenburg an der Havel", "BB", "UAS", "th-brandenburg.de", "public"),
    ("Technische Hochschule Wildau", "Technical University of Applied Sciences Wildau", "Wildau", "BB", "UAS", "th-wildau.de", "public"),
    ("Fachhochschule Potsdam", "Potsdam University of Applied Sciences", "Potsdam", "BB", "UAS", "fh-potsdam.de", "public"),
    ("Hochschule für nachhaltige Entwicklung Eberswalde", "Eberswalde University for Sustainable Development", "Eberswalde", "BB", "UAS", "hnee.de", "public"),
    ("Filmuniversität Babelsberg Konrad Wolf", "Film University Babelsberg", "Potsdam", "BB", "ART", "filmuniversitaet.de", "public"),
    ("GISMA University of Applied Sciences", "GISMA University of Applied Sciences", "Potsdam", "BB", "UAS", "gisma.com", "private"),
    # ---------------- Bremen
    ("Universität Bremen", "University of Bremen", "Bremen", "HB", "U", "uni-bremen.de", "public"),
    ("Hochschule Bremen", "City University of Applied Sciences Bremen", "Bremen", "HB", "UAS", "hs-bremen.de", "public"),
    ("Hochschule Bremerhaven", "Bremerhaven University of Applied Sciences", "Bremerhaven", "HB", "UAS", "hs-bremerhaven.de", "public"),
    ("Constructor University", "Constructor University", "Bremen", "HB", "U", "constructor.university", "private"),
    # ---------------- Hamburg
    ("Universität Hamburg", "University of Hamburg", "Hamburg", "HH", "U", "uni-hamburg.de", "public"),
    ("Technische Universität Hamburg", "Hamburg University of Technology (TUHH)", "Hamburg", "HH", "TU", "tuhh.de", "public"),
    ("Hochschule für Angewandte Wissenschaften Hamburg", "HAW Hamburg", "Hamburg", "HH", "UAS", "haw-hamburg.de", "public"),
    ("HafenCity Universität Hamburg", "HafenCity University Hamburg", "Hamburg", "HH", "U", "hcu-hamburg.de", "public"),
    ("Hochschule für Musik und Theater Hamburg", "Hamburg University of Music and Theatre", "Hamburg", "HH", "ART", "hfmt-hamburg.de", "public"),
    ("Kühne Logistics University", "Kühne Logistics University (KLU)", "Hamburg", "HH", "U", "the-klu.org", "private"),
    ("Bucerius Law School", "Bucerius Law School", "Hamburg", "HH", "U", "law-school.de", "private"),
    # ---------------- Hesse
    ("Goethe-Universität Frankfurt am Main", "Goethe University Frankfurt", "Frankfurt am Main", "HE", "U", "uni-frankfurt.de", "public"),
    ("Technische Universität Darmstadt", "Technical University of Darmstadt", "Darmstadt", "HE", "TU", "tu-darmstadt.de", "public"),
    ("Justus-Liebig-Universität Gießen", "University of Giessen", "Gießen", "HE", "U", "uni-giessen.de", "public"),
    ("Philipps-Universität Marburg", "University of Marburg", "Marburg", "HE", "U", "uni-marburg.de", "public"),
    ("Universität Kassel", "University of Kassel", "Kassel", "HE", "U", "uni-kassel.de", "public"),
    ("Frankfurt University of Applied Sciences", "Frankfurt University of Applied Sciences", "Frankfurt am Main", "HE", "UAS", "frankfurt-university.de", "public"),
    ("Hochschule Darmstadt", "Darmstadt University of Applied Sciences (h_da)", "Darmstadt", "HE", "UAS", "h-da.de", "public"),
    ("Hochschule RheinMain", "RheinMain University of Applied Sciences", "Wiesbaden", "HE", "UAS", "hs-rm.de", "public"),
    ("Technische Hochschule Mittelhessen", "Technische Hochschule Mittelhessen (THM)", "Gießen", "HE", "UAS", "thm.de", "public"),
    ("Hochschule Fulda", "Fulda University of Applied Sciences", "Fulda", "HE", "UAS", "hs-fulda.de", "public"),
    ("Hochschule für Gestaltung Offenbach", "Offenbach University of Art and Design", "Offenbach", "HE", "ART", "hfg-offenbach.de", "public"),
    ("Frankfurt School of Finance & Management", "Frankfurt School of Finance & Management", "Frankfurt am Main", "HE", "U", "frankfurt-school.de", "private"),
    ("EBS Universität für Wirtschaft und Recht", "EBS University of Business and Law", "Oestrich-Winkel", "HE", "U", "ebs.edu", "private"),
    # ---------------- Mecklenburg-Vorpommern
    ("Universität Rostock", "University of Rostock", "Rostock", "MV", "U", "uni-rostock.de", "public"),
    ("Universität Greifswald", "University of Greifswald", "Greifswald", "MV", "U", "uni-greifswald.de", "public"),
    ("Hochschule Wismar", "Wismar University of Applied Sciences", "Wismar", "MV", "UAS", "hs-wismar.de", "public"),
    ("Hochschule Stralsund", "Stralsund University of Applied Sciences", "Stralsund", "MV", "UAS", "hochschule-stralsund.de", "public"),
    ("Hochschule Neubrandenburg", "Neubrandenburg University of Applied Sciences", "Neubrandenburg", "MV", "UAS", "hs-nb.de", "public"),
    # ---------------- Lower Saxony
    ("Gottfried Wilhelm Leibniz Universität Hannover", "Leibniz University Hannover", "Hannover", "NI", "U", "uni-hannover.de", "public"),
    ("Technische Universität Braunschweig", "TU Braunschweig", "Braunschweig", "NI", "TU", "tu-braunschweig.de", "public"),
    ("Georg-August-Universität Göttingen", "University of Göttingen", "Göttingen", "NI", "U", "uni-goettingen.de", "public"),
    ("Technische Universität Clausthal", "Clausthal University of Technology", "Clausthal-Zellerfeld", "NI", "TU", "tu-clausthal.de", "public"),
    ("Carl von Ossietzky Universität Oldenburg", "University of Oldenburg", "Oldenburg", "NI", "U", "uni-oldenburg.de", "public"),
    ("Universität Osnabrück", "Osnabrück University", "Osnabrück", "NI", "U", "uni-osnabrueck.de", "public"),
    ("Leuphana Universität Lüneburg", "Leuphana University Lüneburg", "Lüneburg", "NI", "U", "leuphana.de", "public"),
    ("Universität Hildesheim", "University of Hildesheim", "Hildesheim", "NI", "U", "uni-hildesheim.de", "public"),
    ("Universität Vechta", "University of Vechta", "Vechta", "NI", "U", "uni-vechta.de", "public"),
    ("Medizinische Hochschule Hannover", "Hannover Medical School (MHH)", "Hannover", "NI", "MED", "mhh.de", "public"),
    ("Stiftung Tierärztliche Hochschule Hannover", "University of Veterinary Medicine Hannover", "Hannover", "NI", "MED", "tiho-hannover.de", "public"),
    ("Hochschule Hannover", "Hochschule Hannover – University of Applied Sciences and Arts", "Hannover", "NI", "UAS", "hs-hannover.de", "public"),
    ("Ostfalia Hochschule für angewandte Wissenschaften", "Ostfalia University of Applied Sciences", "Wolfenbüttel", "NI", "UAS", "ostfalia.de", "public"),
    ("Hochschule Osnabrück", "Osnabrück University of Applied Sciences", "Osnabrück", "NI", "UAS", "hs-osnabrueck.de", "public"),
    ("Jade Hochschule", "Jade University of Applied Sciences", "Wilhelmshaven", "NI", "UAS", "jade-hs.de", "public"),
    ("Hochschule Emden/Leer", "Emden/Leer University of Applied Sciences", "Emden", "NI", "UAS", "hs-emden-leer.de", "public"),
    ("HAWK Hochschule Hildesheim/Holzminden/Göttingen", "HAWK University of Applied Sciences and Arts", "Hildesheim", "NI", "UAS", "hawk.de", "public"),
    # ---------------- North Rhine-Westphalia
    ("Rheinisch-Westfälische Technische Hochschule Aachen", "RWTH Aachen University", "Aachen", "NW", "TU", "rwth-aachen.de", "public"),
    ("Universität Bielefeld", "Bielefeld University", "Bielefeld", "NW", "U", "uni-bielefeld.de", "public"),
    ("Ruhr-Universität Bochum", "Ruhr University Bochum", "Bochum", "NW", "U", "ruhr-uni-bochum.de", "public"),
    ("Rheinische Friedrich-Wilhelms-Universität Bonn", "University of Bonn", "Bonn", "NW", "U", "uni-bonn.de", "public"),
    ("Technische Universität Dortmund", "TU Dortmund University", "Dortmund", "NW", "TU", "tu-dortmund.de", "public"),
    ("Universität Duisburg-Essen", "University of Duisburg-Essen", "Essen", "NW", "U", "uni-due.de", "public"),
    ("Heinrich-Heine-Universität Düsseldorf", "Heinrich Heine University Düsseldorf", "Düsseldorf", "NW", "U", "hhu.de", "public"),
    ("FernUniversität in Hagen", "FernUniversität in Hagen (distance learning)", "Hagen", "NW", "U", "fernuni-hagen.de", "public"),
    ("Universität zu Köln", "University of Cologne", "Cologne", "NW", "U", "uni-koeln.de", "public"),
    ("Universität Münster", "University of Münster", "Münster", "NW", "U", "uni-muenster.de", "public"),
    ("Universität Paderborn", "Paderborn University", "Paderborn", "NW", "U", "uni-paderborn.de", "public"),
    ("Universität Siegen", "University of Siegen", "Siegen", "NW", "U", "uni-siegen.de", "public"),
    ("Bergische Universität Wuppertal", "University of Wuppertal", "Wuppertal", "NW", "U", "uni-wuppertal.de", "public"),
    ("Deutsche Sporthochschule Köln", "German Sport University Cologne", "Cologne", "NW", "MED", "dshs-koeln.de", "public"),
    ("FH Aachen", "FH Aachen University of Applied Sciences", "Aachen", "NW", "UAS", "fh-aachen.de", "public"),
    ("Technische Hochschule Köln", "TH Köln – University of Applied Sciences", "Cologne", "NW", "UAS", "th-koeln.de", "public"),
    ("Hochschule Bonn-Rhein-Sieg", "Bonn-Rhein-Sieg University of Applied Sciences", "Sankt Augustin", "NW", "UAS", "h-brs.de", "public"),
    ("Hochschule Rhein-Waal", "Rhine-Waal University of Applied Sciences", "Kleve", "NW", "UAS", "hochschule-rhein-waal.de", "public"),
    ("Hochschule Hamm-Lippstadt", "Hamm-Lippstadt University of Applied Sciences", "Hamm", "NW", "UAS", "hshl.de", "public"),
    ("Fachhochschule Dortmund", "Dortmund University of Applied Sciences and Arts", "Dortmund", "NW", "UAS", "fh-dortmund.de", "public"),
    ("Hochschule Düsseldorf", "Düsseldorf University of Applied Sciences", "Düsseldorf", "NW", "UAS", "hs-duesseldorf.de", "public"),
    ("Westfälische Hochschule", "Westphalian University of Applied Sciences", "Gelsenkirchen", "NW", "UAS", "w-hs.de", "public"),
    ("Hochschule Bochum", "Bochum University of Applied Sciences", "Bochum", "NW", "UAS", "hochschule-bochum.de", "public"),
    ("FH Münster", "Münster University of Applied Sciences", "Münster", "NW", "UAS", "fh-muenster.de", "public"),
    ("Hochschule Niederrhein", "Niederrhein University of Applied Sciences", "Krefeld", "NW", "UAS", "hs-niederrhein.de", "public"),
    ("Technische Hochschule Ostwestfalen-Lippe", "TH OWL – University of Applied Sciences and Arts", "Lemgo", "NW", "UAS", "th-owl.de", "public"),
    ("Hochschule Bielefeld", "Bielefeld University of Applied Sciences and Arts (HSBI)", "Bielefeld", "NW", "UAS", "hsbi.de", "public"),
    ("Fachhochschule Südwestfalen", "South Westphalia University of Applied Sciences", "Iserlohn", "NW", "UAS", "fh-swf.de", "public"),
    ("Hochschule Ruhr West", "Ruhr West University of Applied Sciences", "Mülheim an der Ruhr", "NW", "UAS", "hochschule-ruhr-west.de", "public"),
    ("Kunstakademie Düsseldorf", "Düsseldorf Art Academy", "Düsseldorf", "NW", "ART", "kunstakademie-duesseldorf.de", "public"),
    ("Hochschule für Musik und Tanz Köln", "Cologne University of Music and Dance", "Cologne", "NW", "ART", "hfmt-koeln.de", "public"),
    ("Folkwang Universität der Künste", "Folkwang University of the Arts", "Essen", "NW", "ART", "folkwang-uni.de", "public"),
    ("Universität Witten/Herdecke", "Witten/Herdecke University", "Witten", "NW", "U", "uni-wh.de", "private"),
    ("FOM Hochschule für Oekonomie & Management", "FOM University of Applied Sciences", "Essen", "NW", "UAS", "fom.de", "private"),
    # ---------------- Rhineland-Palatinate
    ("Johannes Gutenberg-Universität Mainz", "Johannes Gutenberg University Mainz", "Mainz", "RP", "U", "uni-mainz.de", "public"),
    ("Universität Trier", "Trier University", "Trier", "RP", "U", "uni-trier.de", "public"),
    ("Rheinland-Pfälzische Technische Universität Kaiserslautern-Landau", "RPTU Kaiserslautern-Landau", "Kaiserslautern", "RP", "TU", "rptu.de", "public"),
    ("Universität Koblenz", "University of Koblenz", "Koblenz", "RP", "U", "uni-koblenz.de", "public"),
    ("Hochschule Kaiserslautern", "Kaiserslautern University of Applied Sciences", "Kaiserslautern", "RP", "UAS", "hs-kl.de", "public"),
    ("Hochschule Koblenz", "Koblenz University of Applied Sciences", "Koblenz", "RP", "UAS", "hs-koblenz.de", "public"),
    ("Hochschule Mainz", "Mainz University of Applied Sciences", "Mainz", "RP", "UAS", "hs-mainz.de", "public"),
    ("Technische Hochschule Bingen", "TH Bingen University of Applied Sciences", "Bingen", "RP", "UAS", "th-bingen.de", "public"),
    ("Hochschule Trier", "Trier University of Applied Sciences", "Trier", "RP", "UAS", "hochschule-trier.de", "public"),
    ("Hochschule Worms", "Worms University of Applied Sciences", "Worms", "RP", "UAS", "hs-worms.de", "public"),
    ("Hochschule für Wirtschaft und Gesellschaft Ludwigshafen", "Ludwigshafen University of Business and Society", "Ludwigshafen", "RP", "UAS", "hwg-lu.de", "public"),
    ("WHU – Otto Beisheim School of Management", "WHU – Otto Beisheim School of Management", "Vallendar", "RP", "U", "whu.edu", "private"),
    # ---------------- Saarland
    ("Universität des Saarlandes", "Saarland University", "Saarbrücken", "SL", "U", "uni-saarland.de", "public"),
    ("Hochschule für Technik und Wirtschaft des Saarlandes", "htw saar", "Saarbrücken", "SL", "UAS", "htwsaar.de", "public"),
    # ---------------- Saxony
    ("Technische Universität Dresden", "TUD Dresden University of Technology", "Dresden", "SN", "TU", "tu-dresden.de", "public"),
    ("Universität Leipzig", "Leipzig University", "Leipzig", "SN", "U", "uni-leipzig.de", "public"),
    ("Technische Universität Chemnitz", "Chemnitz University of Technology", "Chemnitz", "SN", "TU", "tu-chemnitz.de", "public"),
    ("Technische Universität Bergakademie Freiberg", "TU Bergakademie Freiberg", "Freiberg", "SN", "TU", "tu-freiberg.de", "public"),
    ("Hochschule für Technik und Wirtschaft Dresden", "HTW Dresden", "Dresden", "SN", "UAS", "htw-dresden.de", "public"),
    ("Hochschule für Technik, Wirtschaft und Kultur Leipzig", "HTWK Leipzig", "Leipzig", "SN", "UAS", "htwk-leipzig.de", "public"),
    ("Hochschule Mittweida", "Mittweida University of Applied Sciences", "Mittweida", "SN", "UAS", "hs-mittweida.de", "public"),
    ("Westsächsische Hochschule Zwickau", "Zwickau University of Applied Sciences", "Zwickau", "SN", "UAS", "whz.de", "public"),
    ("Hochschule Zittau/Görlitz", "Zittau/Görlitz University of Applied Sciences", "Zittau", "SN", "UAS", "hszg.de", "public"),
    ("HHL Leipzig Graduate School of Management", "HHL Leipzig Graduate School of Management", "Leipzig", "SN", "U", "hhl.de", "private"),
    # ---------------- Saxony-Anhalt
    ("Martin-Luther-Universität Halle-Wittenberg", "Martin Luther University Halle-Wittenberg", "Halle (Saale)", "ST", "U", "uni-halle.de", "public"),
    ("Otto-von-Guericke-Universität Magdeburg", "Otto von Guericke University Magdeburg", "Magdeburg", "ST", "U", "ovgu.de", "public"),
    ("Hochschule Anhalt", "Anhalt University of Applied Sciences", "Köthen", "ST", "UAS", "hs-anhalt.de", "public"),
    ("Hochschule Magdeburg-Stendal", "Magdeburg-Stendal University of Applied Sciences", "Magdeburg", "ST", "UAS", "h2.de", "public"),
    ("Hochschule Merseburg", "Merseburg University of Applied Sciences", "Merseburg", "ST", "UAS", "hs-merseburg.de", "public"),
    ("Hochschule Harz", "Harz University of Applied Sciences", "Wernigerode", "ST", "UAS", "hs-harz.de", "public"),
    ("Burg Giebichenstein Kunsthochschule Halle", "Burg Giebichenstein University of Art and Design", "Halle (Saale)", "ST", "ART", "burg-halle.de", "public"),
    # ---------------- Schleswig-Holstein
    ("Christian-Albrechts-Universität zu Kiel", "Kiel University", "Kiel", "SH", "U", "uni-kiel.de", "public"),
    ("Universität zu Lübeck", "University of Lübeck", "Lübeck", "SH", "U", "uni-luebeck.de", "public"),
    ("Europa-Universität Flensburg", "Europa-Universität Flensburg", "Flensburg", "SH", "U", "uni-flensburg.de", "public"),
    ("Fachhochschule Kiel", "Kiel University of Applied Sciences", "Kiel", "SH", "UAS", "fh-kiel.de", "public"),
    ("Technische Hochschule Lübeck", "Technische Hochschule Lübeck", "Lübeck", "SH", "UAS", "th-luebeck.de", "public"),
    ("Hochschule Flensburg", "Flensburg University of Applied Sciences", "Flensburg", "SH", "UAS", "hs-flensburg.de", "public"),
    ("Fachhochschule Westküste", "West Coast University of Applied Sciences", "Heide", "SH", "UAS", "fh-westkueste.de", "public"),
    # ---------------- Thuringia
    ("Friedrich-Schiller-Universität Jena", "University of Jena", "Jena", "TH", "U", "uni-jena.de", "public"),
    ("Technische Universität Ilmenau", "Technische Universität Ilmenau", "Ilmenau", "TH", "TU", "tu-ilmenau.de", "public"),
    ("Bauhaus-Universität Weimar", "Bauhaus-Universität Weimar", "Weimar", "TH", "U", "uni-weimar.de", "public"),
    ("Universität Erfurt", "University of Erfurt", "Erfurt", "TH", "U", "uni-erfurt.de", "public"),
    ("Ernst-Abbe-Hochschule Jena", "Ernst-Abbe-Hochschule Jena", "Jena", "TH", "UAS", "eah-jena.de", "public"),
    ("Fachhochschule Erfurt", "Erfurt University of Applied Sciences", "Erfurt", "TH", "UAS", "fh-erfurt.de", "public"),
    ("Hochschule Schmalkalden", "Schmalkalden University of Applied Sciences", "Schmalkalden", "TH", "UAS", "hs-schmalkalden.de", "public"),
    ("Hochschule Nordhausen", "Nordhausen University of Applied Sciences", "Nordhausen", "TH", "UAS", "hs-nordhausen.de", "public"),
    ("IU Internationale Hochschule", "IU International University of Applied Sciences", "Erfurt", "TH", "UAS", "iu.org", "private"),
]

# Official admission pages verified December 2026: domain -> (url, application route, notes)
VERIFIED = {
    "tum.de": ("https://www.tum.de/en/studies/application/master/application-master", "Direct (TUMonline) + uni-assist VPD where required",
               "Master's programs use an aptitude assessment. Non-EU tuition since WS 2024/25: €4,000 or €6,000 per semester for master's; rising to €4,600/€6,800 from WS 2027/28."),
    "kit.edu": ("https://www.intl.kit.edu/istudies/9074.php", "Direct (KIT portal)",
                "Deadlines: restricted (NC) master's 15 Jan / 15 Jul; unrestricted master's 31 Mar / 30 Sep."),
    "uni-stuttgart.de": ("https://www.uni-stuttgart.de/en/study/application/master/", "Direct (C@MPUS)",
                         "Most master's: 15 May – 15 Jul (winter); some 1 Dec – 15 Jan (summer). International programs can differ."),
    "tu-darmstadt.de": ("https://www.tu-darmstadt.de/studieren/studieninteressierte/internationale_studieninteressierte/bewerbung_und_zulassung_international/index.en.jsp",
                        "Direct (TUCaN) + paper documents", "Paper documents must reach the International Admission Office by the deadline."),
    "tu-dresden.de": ("https://tud.de/application", "uni-assist", "APS certificate required for Indian, Chinese and Vietnamese degrees. Non-EU window for many programs: 1 Apr – 31 May."),
    "hu-berlin.de": ("https://www.hu-berlin.de/en/study/before-your-studies/apply/international-students/further-study-programmes", "uni-assist",
                     "Restricted (NC) master's: 2 May – 31 May (winter), 1 Dec – 15 Jan (summer); cut-off deadlines."),
    "uni-hamburg.de": ("https://www.uni-hamburg.de/list-master", "Varies by program", "Requirements and application route differ per master's program."),
    "b-tu.de": ("https://www.b-tu.de/en/study/before-studying/application-admission-enrollment/master-degree-programmes/8-m-foreign-education-foreign-citizen",
                "uni-assist", "International master's: 15 May (WS 2026/27); German-taught: 15 Jul."),
    "tu-freiberg.de": ("https://tu-freiberg.de/en/apply-master", "Varies by program", "English- and German-taught master's; entry requirements listed per program."),
    "lmu.de": ("https://www.lmu.de/en/study/degree-students/applications-for-admission/guidelines-and-faqs/guide-to-applying-for-a-masters-degree/",
               "Program + International Office", "Apply to the program AND register with the International Office (15 Jan summer / 15 Jul winter)."),
    "uni-heidelberg.de": ("https://uni-heidelberg.de/en/study/application-enrolment/starting-your-degree-course-in-the-first-academic-semester/masters-degree-programmes-with-access-restrictions",
                          "Direct (heiCO)", "All master's programs are access-restricted. Baden-Württemberg non-EU tuition applies."),
    "fau.eu": ("https://www.fau.eu/studying/international-students/application-and-enrollment-for-international-applicants/applying-for-a-masters-degree-program-as-an-international-student",
               "Direct (campo)", "APS required for Indian bachelor's degrees. Some master's charge non-EU tuition — check the program."),
    "tu-chemnitz.de": ("https://www.tu-chemnitz.de/studienbewerbung/bew_bamala.php.en", "uni-assist / EduApplication",
                       "Some English master's apply via EduApplication instead of uni-assist."),
    "uni-due.de": ("https://www.uni-due.de/international/application.php", "Direct (UDE portal); some via uni-assist", "No tuition fees, only semester contribution."),
    "h-da.de": ("https://h-da.de/en/application", "uni-assist", "Member of uni-assist."),
}
# Facts we verified without a specific admission page (keep homepage link, but add notes/route)
NOTES = {
    "rwth-aachen.de": ("Direct (RWTHonline)", "Non-EU deadlines: 1 March (winter) and 1 September (summer). No tuition fees for regular programs."),
    "uni-hannover.de": ("uni-assist (VPD)", "Non-EU applicants apply with a VPD from uni-assist."),
    "tu.berlin": ("uni-assist", "Applicants with international qualifications apply via uni-assist."),
    "htw-berlin.de": ("uni-assist", "Non-EU applicants without a German bachelor's apply via uni-assist (Advanced Master's: direct)."),
}


def slugify(s):
    s = unicodedata.normalize("NFKD", s.replace("ß", "ss").replace("ü", "ue").replace("ö", "oe").replace("ä", "ae"))
    s = s.encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def tuition(state, sponsor, domain):
    if sponsor == "private":
        return "Private institution — tuition applies"
    if domain == "tum.de":
        return "€4,000–6,000 / semester (non-EU master's)"
    if state == "BW":
        return "€1,500 / semester (non-EU)"
    if domain == "fau.eu":
        return "Some programs charge non-EU tuition"
    if state == "BY":
        return "Usually none — Bavarian law allows fees, check program"
    return "None (semester contribution only)"


KIND_LABEL = {"U": "University", "TU": "Technical University", "UAS": "University of Applied Sciences",
              "ART": "Art & Music", "MED": "Specialised University"}

today = datetime.date(2026, 12, 5).isoformat()
out, seen = [], set()
for name, en, city, st, kind, domain, sponsor in ROWS:
    slug = slugify(en.split("(")[0]) or slugify(name)
    assert slug not in seen, slug
    seen.add(slug)
    host = "www." + domain
    if domain in ("tu.berlin", "esmt.berlin", "code.berlin", "constructor.university"):
        host = domain
    website = f"https://{host}/"
    v = VERIFIED.get(domain)
    n = NOTES.get(domain)
    out.append({
        "slug": slug,
        "name": name,
        "englishName": en,
        "city": city,
        "stateCode": st,
        "state": STATES[st],
        "type": KIND_LABEL[kind],
        "sponsor": sponsor,
        "website": website,
        "admissionUrl": v[0] if v else website,
        "linkStatus": "Verified" if v else "Homepage – verify",
        "applicationRoute": v[1] if v else (n[0] if n else "Check admission page"),
        "tuitionNonEu": tuition(st, sponsor, domain),
        "notes": v[2] if v else (n[1] if n else ""),
        "lastVerified": today if (v or n) else None,
    })

out.sort(key=lambda r: (r["state"], r["englishName"]))
path = pathlib.Path(__file__).with_name("universities.json")
path.write_text(json.dumps(out, ensure_ascii=False, indent=1))
print(len(out), "institutions;", sum(r["linkStatus"] == "Verified" for r in out), "verified admission pages")
