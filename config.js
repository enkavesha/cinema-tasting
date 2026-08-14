const CURRENT_EPISODE = "03";

const CONFIG = {

    projectName: "Кинодегустация",

    instagram:
        "https://instagram.com/six_stars_space",

    storagePrefix:
        "cinema-tasting",
		
    api: "https://script.google.com/macros/s/AKfycbyvqH2NOzRnwCcqEB0Sc74AiNLGblTLja7-EB3OKQLwOUGXOQSx5KYD5g4Lk6hkUqSBuw/exec",

};

const script =
    document.createElement("script");

script.src =
    `episodes/${CURRENT_EPISODE}.js`;

script.onload = () => {

    init();

};

document.head.appendChild(script);